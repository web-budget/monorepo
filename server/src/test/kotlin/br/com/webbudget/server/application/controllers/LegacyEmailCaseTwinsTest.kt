package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.services.administration.AccountActivationService
import br.com.webbudget.server.infrastructure.repository.administration.AccountActivationAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.jooq.administration.tables.references.GRANTS
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import br.com.webbudget.server.utilities.findByUserEmail
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.crypto.password.PasswordEncoder
import java.time.LocalDateTime
import java.util.UUID

class LegacyEmailCaseTwinsTest : BaseIntegrationTest() {

    override val checksMail = true

    @Autowired
    private lateinit var dsl: DSLContext

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var passwordEncoder: PasswordEncoder

    @Autowired
    private lateinit var accountActivationService: AccountActivationService

    @Autowired
    private lateinit var accountActivationAttemptRepository: AccountActivationAttemptRepository

    @Autowired
    private lateinit var passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository

    private val insertedIds = mutableListOf<UUID>()

    @BeforeEach
    fun dropTheUniqueIndexLikeAnInstanceThatSkippedIt() {
        dsl.execute("DROP INDEX IF EXISTS administration.users_email_lower_key")
    }

    @AfterEach
    fun removeInsertedRowsAndRestoreTheIndex() {
        try {
            val userIds = dsl.select(USERS.ID).from(USERS).where(USERS.EXTERNAL_ID.`in`(insertedIds)).fetch(USERS.ID)
            dsl.deleteFrom(GRANTS).where(GRANTS.ID_USER.`in`(userIds)).execute()
            dsl.deleteFrom(USERS).where(USERS.ID.`in`(userIds)).execute()
        } finally {
            insertedIds.clear()
            dsl.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON administration.users (lower(email))")
        }
    }

    @Test
    fun `should keep the password login of both accounts of a legacy case twin pair`() {

        insertUser("Legacy.Twin@legacy-case.test", "first-password")
        insertUser("legacy.twin@legacy-case.test", "second-password")

        authenticateAnonymously()

        assertThat(login("Legacy.Twin@legacy-case.test", "first-password")).isNotBlank()
        assertThat(login("legacy.twin@legacy-case.test", "second-password")).isNotBlank()
    }

    @Test
    fun `should not turn a legacy upper case admin e-mail into the main admin`() {

        val impostorId = insertUser("ADMIN@webbudget.com.br", "impostor-password")

        assertThat(login(User.ADMIN_USERNAME, ADMIN_PASSWORD)).isNotBlank()
        assertThat(userRepository.findByEmail(User.ADMIN_USERNAME)!!.isMainAdmin()).isTrue()
        assertThat(userRepository.findByExternalId(impostorId)!!.isMainAdmin()).isFalse()
    }

    @Test
    fun `should look up the active approved account before the exact case one of a case twin pair`() {

        insertUser("Victim.Twin@legacy-case.test", "attacker-password", active = false, status = "PENDING")
        val activeId = insertUser("victim.twin@legacy-case.test", "victim-password")

        assertThat(userRepository.findByEmail("Victim.Twin@legacy-case.test")!!.externalId).isEqualTo(activeId)
        assertThat(userRepository.findByEmail("victim.twin@legacy-case.test")!!.externalId).isEqualTo(activeId)
        authenticateAnonymously()

        assertThat(login("Victim.Twin@legacy-case.test", "victim-password")).isNotBlank()
        assertThatThrownBy { login("Victim.Twin@legacy-case.test", "attacker-password") }.isInstanceOf(IllegalStateException::class.java)
    }

    @Test
    fun `should update an account that has a case twin without touching its e-mail`() {

        insertUser("Legacy.Edit@legacy-case.test", "first-password")
        val twinId = insertUser("legacy.edit@legacy-case.test", "second-password")

        restTestClient.put()
            .uri("/private/v1/administration/users/$twinId")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"active": true, "name": "Renamed Twin", "defaultLanguage": "PT_BR", "roles": ["FINANCIAL"]}""")
            .exchange()
            .expectStatus().isOk

        val stored = dsl.select(USERS.NAME, USERS.EMAIL).from(USERS).where(USERS.EXTERNAL_ID.eq(twinId)).fetchOne()!!

        assertThat(stored.value1()).isEqualTo("Renamed Twin")
        assertThat(stored.value2()).isEqualTo("legacy.edit@legacy-case.test")
    }

    @Test
    fun `should send the recovery e-mail when the address is typed in another case`() {

        createLoginUser("forgot.case@legacy-case.test", PASSWORD)
        authenticateAnonymously()

        restTestClient.patch()
            .uri("/private/v1/accounts/forgot-password")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"email": "Forgot.CASE@legacy-case.test"}""")
            .exchange()
            .expectStatus().isAccepted

        assertThat(greenMail.receivedMessages).hasSize(1)
        assertThat(passwordRecoverAttemptRepository.findByUserEmail("forgot.case@legacy-case.test")).hasSize(1)
    }

    @Test
    fun `should request and complete the activation when the address is typed in another case`() {

        createLoginUser("activate.case@legacy-case.test", PASSWORD, active = false)
        authenticateAnonymously()

        accountActivationService.requestActivation("Activate.CASE@legacy-case.test")

        val attempt = accountActivationAttemptRepository.findByUserEmail("activate.case@legacy-case.test").single()

        restTestClient.patch()
            .uri("/private/v1/accounts/activate")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"token": "${attempt.token}", "email": "ACTIVATE.case@legacy-case.test"}""")
            .exchange()
            .expectStatus().isOk

        assertThat(userRepository.findByEmail("activate.case@legacy-case.test")!!.active).isTrue()
    }

    private fun insertUser(email: String, password: String, active: Boolean = true, status: String = "APPROVED"): UUID {

        val externalId = UUID.randomUUID()

        dsl.insertInto(USERS)
            .set(USERS.EXTERNAL_ID, externalId)
            .set(USERS.VERSION, 0)
            .set(USERS.CREATED_ON, LocalDateTime.now())
            .set(USERS.ACTIVE, active)
            .set(USERS.NAME, "Legacy User")
            .set(USERS.EMAIL, email)
            .set(USERS.PASSWORD, passwordEncoder.encode(password))
            .set(USERS.DEFAULT_LANGUAGE, "PT_BR")
            .set(USERS.STATUS, status)
            .set(USERS.AUTH_PROVIDER, "LOCAL")
            .execute()

        insertedIds.add(externalId)

        return externalId
    }

    companion object {
        private const val PASSWORD = "legacy-case-password"
    }
}
