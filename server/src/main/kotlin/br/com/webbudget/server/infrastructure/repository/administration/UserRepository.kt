package br.com.webbudget.server.infrastructure.repository.administration

import br.com.webbudget.server.domain.entities.administration.AuthProvider
import br.com.webbudget.server.domain.entities.administration.Grant
import br.com.webbudget.server.domain.entities.administration.Language
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.entities.administration.UserStatus
import br.com.webbudget.server.domain.entities.administration.normalizedEmail
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.administration.tables.Users
import br.com.webbudget.server.jooq.administration.tables.references.GRANTS
import br.com.webbudget.server.jooq.administration.tables.references.ROLES
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class UserRepository(
    private val dsl: DSLContext,
    private val grantRepository: GrantRepository
) {

    fun existsByEmail(email: String): Boolean = dsl.fetchExists(
        dsl.selectOne().from(USERS).where(DSL.lower(USERS.EMAIL).eq(email.normalizedEmail()))
    )

    fun findByExternalId(externalId: UUID): User? = findOne { users -> users.EXTERNAL_ID.eq(externalId) }

    fun findByEmail(email: String): User? {

        val users = USERS.`as`("users")

        return dsl.select(users, grantsOf(users))
            .from(users)
            .where(DSL.lower(users.EMAIL).eq(email.normalizedEmail()))
            .orderBy(
                users.ACTIVE.desc(),
                DSL.`when`(users.STATUS.eq(UserStatus.APPROVED.name), 0).otherwise(1),
                DSL.`when`(users.EMAIL.eq(email.trim()), 0).otherwise(1),
                users.ID
            )
            .limit(1)
            .fetchOne()
            ?.let { record -> record.value1().toUser(record.value2()) }
    }

    fun lockById(id: Long) {
        dsl.selectOne().from(USERS).where(USERS.ID.eq(id)).forNoKeyUpdate().fetch()
    }

    fun findByGoogleSub(googleSub: String): User? = findOne { users -> users.GOOGLE_SUB.eq(googleSub) }

    fun findApprovedAdministrators(): List<User> {

        val users = USERS.`as`("users")
        val grants = GRANTS.`as`("grants")
        val roles = ROLES.`as`("roles")

        val administratorGrants = DSL.selectOne()
            .from(grants)
            .join(roles).on(roles.ID.eq(grants.ID_ROLE))
            .where(grants.ID_USER.eq(users.ID))
            .and(roles.NAME.eq(Role.ADMINISTRATION))

        return dsl.selectFrom(users)
            .where(users.STATUS.eq(UserStatus.APPROVED.name))
            .and(users.ACTIVE.isTrue)
            .and(DSL.exists(administratorGrants))
            .orderBy(users.ID.asc())
            .fetch()
            .map { record -> record.toUser() }
    }

    fun findDueDateNoticeRecipients(): List<User> {

        val users = USERS.`as`("users")
        val grants = GRANTS.`as`("grants")
        val roles = ROLES.`as`("roles")

        val financialGrants = DSL.selectOne()
            .from(grants)
            .join(roles).on(roles.ID.eq(grants.ID_ROLE))
            .where(grants.ID_USER.eq(users.ID))
            .and(roles.NAME.eq(Role.FINANCIAL))

        return dsl.selectFrom(users)
            .where(users.STATUS.eq(UserStatus.APPROVED.name))
            .and(users.ACTIVE.isTrue)
            .and(users.DUE_DATE_NOTICES.isTrue)
            .and(DSL.exists(financialGrants))
            .orderBy(users.ID.asc())
            .fetch()
            .map { record -> record.toUser() }
    }

    fun findAll(filter: String?, active: Boolean?, status: UserStatus?, pageable: Pageable): PagedModel<User> {

        val users = USERS.`as`("users")

        val condition = filterCondition(users, filter, active, status)

        val sortable = mapOf(
            "name" to users.NAME,
            "email" to users.EMAIL,
            "active" to users.ACTIVE,
            "createdOn" to users.CREATED_ON
        )

        val records = dsl.selectFrom(users)
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, users.CREATED_ON, users.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()

        val grants = grantRepository.findByUserIds(records.map { it.id!! })
        val content = records.map { record -> record.toUser(grants[record.id].orEmpty()) }

        val total = dsl.fetchCount(users, condition)

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByStatus(filter: String?, active: Boolean?): Map<UserStatus, Int> {

        val users = USERS.`as`("users")

        return dsl.select(users.STATUS, DSL.count())
            .from(users)
            .where(filterCondition(users, filter, active, null))
            .groupBy(users.STATUS)
            .fetch()
            .associate { record -> UserStatus.valueOf(record.value1()!!) to record.value2()!! }
    }

    private fun filterCondition(users: Users, filter: String?, active: Boolean?, status: UserStatus?): Condition = listOfNotNull(
        active?.let { users.ACTIVE.eq(it) },
        status?.let { users.STATUS.eq(it.name) },
        filter?.let { text -> users.NAME.containsIgnoringAccents(text).or(users.EMAIL.containsIgnoringAccents(text)) }
    ).fold(DSL.noCondition()) { accumulated, current -> accumulated.and(current) }

    fun insert(user: User): User {
        val record = dsl.insertInto(USERS)
            .set(USERS.EXTERNAL_ID, UUID.randomUUID())
            .set(USERS.VERSION, 0)
            .set(USERS.CREATED_ON, LocalDateTime.now())
            .set(USERS.ACTIVE, user.active)
            .set(USERS.NAME, user.name)
            .set(USERS.EMAIL, user.email)
            .set(USERS.PASSWORD, user.password)
            .set(USERS.DEFAULT_LANGUAGE, user.defaultLanguage.name)
            .set(USERS.STATUS, user.status.name)
            .set(USERS.AUTH_PROVIDER, user.authProvider.name)
            .set(USERS.GOOGLE_SUB, user.googleSub)
            .returning()
            .fetchSingle()

        user.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        user.credentialsVersion = record.credentialsVersion!!
        return user
    }

    fun linkGoogleAccount(user: User, googleSub: String): User {
        val record = dsl.update(USERS)
            .set(USERS.GOOGLE_SUB, googleSub)
            .set(USERS.AUTH_PROVIDER, AuthProvider.GOOGLE.name)
            .setNull(USERS.PASSWORD)
            .set(USERS.CREDENTIALS_VERSION, USERS.CREDENTIALS_VERSION.plus(1))
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(user.id))
            .and(USERS.VERSION.eq(user.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        user.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        user.password = null
        user.googleSub = googleSub
        user.authProvider = AuthProvider.GOOGLE
        user.credentialsVersion = record.credentialsVersion!!
        return user
    }

    fun update(user: User, revokeSessions: Boolean = false): User {
        val record = dsl.update(USERS)
            .set(USERS.ACTIVE, user.active)
            .set(USERS.NAME, user.name)
            .set(USERS.DEFAULT_LANGUAGE, user.defaultLanguage.name)
            .set(USERS.CREDENTIALS_VERSION, USERS.CREDENTIALS_VERSION.plus(if (revokeSessions) 1 else 0))
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(user.id))
            .and(USERS.VERSION.eq(user.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        user.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        user.credentialsVersion = record.credentialsVersion!!
        return user
    }

    fun updateDefaultLanguage(userId: Long, language: Language) {
        dsl.update(USERS)
            .set(USERS.DEFAULT_LANGUAGE, language.name)
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(userId))
            .execute()
    }

    fun updateName(userId: Long, name: String) {
        dsl.update(USERS)
            .set(USERS.NAME, name)
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(userId))
            .execute()
    }

    fun updateDueDateNotices(userId: Long, enabled: Boolean) {
        dsl.update(USERS)
            .set(USERS.DUE_DATE_NOTICES, enabled)
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(userId))
            .execute()
    }

    fun updatePassword(user: User, passwordHash: String): User {
        val record = dsl.update(USERS)
            .set(USERS.PASSWORD, passwordHash)
            .set(USERS.CREDENTIALS_VERSION, USERS.CREDENTIALS_VERSION.plus(1))
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(user.id))
            .and(USERS.VERSION.eq(user.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        user.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        user.password = record.password!!
        user.credentialsVersion = record.credentialsVersion!!
        return user
    }

    fun updateStatus(
        user: User,
        expected: UserStatus,
        target: UserStatus,
        revokeSessions: Boolean = false,
        activate: Boolean = false
    ): User {
        val record = dsl.update(USERS)
            .set(USERS.STATUS, target.name)
            .set(USERS.ACTIVE, DSL.iif(DSL.condition(activate), DSL.inline(true), USERS.ACTIVE))
            .set(USERS.CREDENTIALS_VERSION, USERS.CREDENTIALS_VERSION.plus(if (revokeSessions) 1 else 0))
            .set(USERS.VERSION, USERS.VERSION.plus(1))
            .set(USERS.LAST_UPDATE, LocalDateTime.now())
            .where(USERS.ID.eq(user.id))
            .and(USERS.VERSION.eq(user.version))
            .and(USERS.STATUS.eq(expected.name))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        user.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        user.status = target
        user.active = record.active!!
        user.credentialsVersion = record.credentialsVersion!!
        return user
    }

    fun findTotpSecret(userId: Long): String? = dsl.select(USERS.TOTP_SECRET)
        .from(USERS)
        .where(USERS.ID.eq(userId))
        .fetchOne(USERS.TOTP_SECRET)

    fun updateTotpSecret(userId: Long, secret: String): Boolean = dsl.update(USERS)
        .set(USERS.TOTP_SECRET, secret)
        .where(USERS.ID.eq(userId))
        .and(USERS.TOTP_ENABLED.isFalse)
        .execute() == 1

    fun enableTotp(userId: Long, secret: String): Boolean = dsl.update(USERS)
        .set(USERS.TOTP_ENABLED, true)
        .where(USERS.ID.eq(userId))
        .and(USERS.TOTP_ENABLED.isFalse)
        .and(USERS.TOTP_SECRET.eq(secret))
        .execute() == 1

    fun resetTotp(userId: Long) {
        dsl.update(USERS)
            .setNull(USERS.TOTP_SECRET)
            .set(USERS.TOTP_ENABLED, false)
            .where(USERS.ID.eq(userId))
            .execute()
    }

    fun delete(user: User) {
        dsl.deleteFrom(USERS)
            .where(USERS.ID.eq(user.id))
            .execute()
    }

    private fun findOne(condition: (Users) -> Condition): User? {
        val users = USERS.`as`("users")

        return dsl.select(users, grantsOf(users))
            .from(users)
            .where(condition(users))
            .fetchOne()
            ?.let { record -> record.value1().toUser(record.value2()) }
    }

    private fun grantsOf(users: Users): Field<List<Grant>> {

        val grants = GRANTS.`as`("grants")
        val roles = ROLES.`as`("roles")

        return DSL.multiset(
            DSL.select(grants, roles)
                .from(grants)
                .join(roles).on(roles.ID.eq(grants.ID_ROLE))
                .where(grants.ID_USER.eq(users.ID))
                .orderBy(roles.NAME)
        ).convertFrom { records -> records.map { record -> record.value1().toGrant(record.value2().toRole()) } }
    }
}
