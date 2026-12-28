package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.domain.entities.administration.AuthProvider
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.entities.administration.UserStatus
import br.com.webbudget.server.domain.entities.administration.normalizedEmail
import br.com.webbudget.server.domain.exceptions.AccountWithoutPasswordException
import br.com.webbudget.server.domain.exceptions.InvalidUserStatusTransitionException
import br.com.webbudget.server.domain.exceptions.MainAdminDeletionException
import br.com.webbudget.server.domain.exceptions.UnknownRolesException
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.domain.validators.administration.UserValidator
import br.com.webbudget.server.infrastructure.config.security.DemoModeGuard
import br.com.webbudget.server.infrastructure.config.security.SelfActionGuard
import br.com.webbudget.server.infrastructure.config.security.TotpAccountAttemptLimiter
import br.com.webbudget.server.infrastructure.repository.administration.AccountActivationAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.GrantRepository
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.RoleRepository
import br.com.webbudget.server.infrastructure.repository.administration.TrustedDeviceRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

@Service
class UserService(
    private val userRepository: UserRepository,
    private val grantRepository: GrantRepository,
    private val passwordEncoder: PasswordEncoder,
    private val roleRepository: RoleRepository,
    private val selfActionGuard: SelfActionGuard,
    private val demoModeGuard: DemoModeGuard,
    private val accountMailNotifier: AccountMailNotifier,
    private val securityNoticeNotifier: SecurityNoticeNotifier,
    private val accountActivationService: AccountActivationService,
    private val passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository,
    private val accountActivationAttemptRepository: AccountActivationAttemptRepository,
    private val trustedDeviceRepository: TrustedDeviceRepository,
    private val totpAccountAttemptLimiter: TotpAccountAttemptLimiter,
    private val transactionTemplate: TransactionTemplate,
    @OnCreateValidation
    private val creationValidators: List<UserValidator>
) {

    fun createAccount(user: User, roles: List<String>, notifyAccountCreated: Boolean = false): UUID {

        user.email = user.email.normalizedEmail()

        creationValidators.forEach { it.validate(user) }

        val granted = resolveRoles(roles)

        user.password = passwordEncoder.encode(requireNotNull(user.password) { "A local account needs a password" })!!

        return transactionTemplate.execute {

            val saved = userRepository.insert(user)

            grantRoles(saved, granted)

            if (notifyAccountCreated) {
                accountActivationService.requestActivation(saved.email)
            }

            saved.externalId!!
        }
    }

    @Transactional
    fun createGoogleAccount(user: User): User {

        user.email = user.email.normalizedEmail()

        creationValidators.forEach { it.validate(user) }

        val saved = userRepository.insert(user)

        accountMailNotifier.notifyPendingApproval(saved)

        return saved
    }

    @Transactional
    fun updateAccount(user: User, roles: List<String>): User {

        demoModeGuard.assertNotProtectedAccount(user.email)

        selfActionGuard.assertRolesAndActivationUnchanged(user, roles)

        val granted = resolveRoles(roles)

        val wasActive = requireNotNull(userRepository.findByExternalId(user.externalId!!)).active

        val saved = userRepository.update(user, revokeSessions = wasActive && !user.active)

        if (wasActive != saved.active) {
            accountActivationAttemptRepository.consumePendingByUserId(saved.id!!)
        }

        grantRepository.deleteByUserId(saved.id!!)
        grantRoles(saved, granted)

        return saved.apply {
            this.grants = grantRepository.findByUserIds(listOf(saved.id!!))[saved.id].orEmpty().toMutableList()
        }
    }

    fun updatePassword(user: User, password: String, alsoInTheSameTransaction: (User) -> Unit = {}): User {

        demoModeGuard.assertNotProtectedAccount(user.email)

        val passwordHash = passwordEncoder.encode(password)!!

        return transactionTemplate.execute {
            userRepository.updatePassword(user, passwordHash).also(alsoInTheSameTransaction)
        }
    }

    fun resetPassword(user: User, password: String): User {

        demoModeGuard.assertNotProtectedAccount(user.email)

        selfActionGuard.assertNotSelf(user)

        if (user.authProvider != AuthProvider.LOCAL) {
            throw AccountWithoutPasswordException()
        }

        return updatePassword(user, password) {
            securityNoticeNotifier.notifyPasswordChanged(it, PasswordChangedBy.ADMINISTRATOR)
        }
    }

    @Transactional
    fun approve(user: User, roleNames: List<String>): User {

        selfActionGuard.assertNotSelf(user)

        requireStatus(user, UserStatus.PENDING)

        val roles = resolveRoles(roleNames)

        grantRepository.deleteByUserId(user.id!!)
        grantRoles(user, roles)

        val approved = userRepository.updateStatus(user, UserStatus.PENDING, UserStatus.APPROVED, activate = true)

        accountActivationAttemptRepository.consumePendingByUserId(approved.id!!)

        accountMailNotifier.notifyAccountApproved(approved, roles.map { it.name })

        return approved
    }

    @Transactional
    fun block(user: User): User {

        demoModeGuard.assertNotProtectedAccount(user.email)

        selfActionGuard.assertNotSelf(user)

        requireStatus(user, UserStatus.APPROVED)

        val blocked = userRepository.updateStatus(user, UserStatus.APPROVED, UserStatus.BLOCKED, revokeSessions = true)

        accountMailNotifier.notifyAccountBlocked(blocked)

        return blocked
    }

    @Transactional
    fun unblock(user: User): User {

        requireStatus(user, UserStatus.BLOCKED)

        val unblocked = userRepository.updateStatus(user, UserStatus.BLOCKED, UserStatus.APPROVED)

        accountMailNotifier.notifyAccountUnblocked(unblocked)

        return unblocked
    }

    @Transactional
    fun resetTotp(user: User) {

        demoModeGuard.assertNotProtectedAccount(user.email)

        selfActionGuard.assertNotSelf(user)

        val userId = requireNotNull(user.id) { "Cannot reset the TOTP of an unsaved user" }

        trustedDeviceRepository.deleteByUserId(userId)
        userRepository.resetTotp(userId)
        totpAccountAttemptLimiter.clearFailures(requireNotNull(user.externalId).toString())

        securityNoticeNotifier.notifyTotpReset(user)
    }

    @Transactional
    fun deleteAccount(user: User) {

        demoModeGuard.assertNotProtectedAccount(user.email)

        if (user.isMainAdmin()) {
            throw MainAdminDeletionException()
        }

        selfActionGuard.assertNotSelf(user)

        val userId = requireNotNull(user.id) { "Cannot delete an unsaved user" }

        grantRepository.deleteByUserId(userId)
        passwordRecoverAttemptRepository.deleteByUserId(userId)
        accountActivationAttemptRepository.deleteByUserId(userId)
        trustedDeviceRepository.deleteByUserId(userId)

        userRepository.delete(user)
    }

    private fun requireStatus(user: User, expected: UserStatus) {
        if (user.status != expected) {
            throw InvalidUserStatusTransitionException(user.status, expected)
        }
    }

    private fun resolveRoles(roleNames: List<String>): List<Role> {

        val found = roleNames.distinct().associateWith { roleRepository.findByName(it) }
        val unknown = found.filterValues { it == null }.keys

        if (unknown.isNotEmpty()) {
            throw UnknownRolesException(unknown)
        }

        return found.values.filterNotNull()
    }

    private fun grantRoles(user: User, roles: List<Role>) {
        roles.forEach { role -> grantRepository.insert(user.id!!, role) }
    }
}
