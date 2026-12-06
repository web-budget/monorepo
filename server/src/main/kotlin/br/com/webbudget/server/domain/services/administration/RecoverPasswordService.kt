package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.domain.entities.administration.AuthProvider
import br.com.webbudget.server.domain.entities.administration.PasswordRecoverAttempt
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVALID_TOKEN
import br.com.webbudget.server.infrastructure.config.security.RecoveryAttemptLimiter
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import io.github.oshai.kotlinlogging.KotlinLogging
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Duration
import java.time.LocalDateTime
import java.util.UUID

private val logger = KotlinLogging.logger {}

@Service
@Transactional(readOnly = true)
class RecoverPasswordService(
    private val userService: UserService,
    private val securityNoticeNotifier: SecurityNoticeNotifier,
    private val userRepository: UserRepository,
    private val accountMailNotifier: AccountMailNotifier,
    private val recoveryAttemptLimiter: RecoveryAttemptLimiter,
    private val passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository
) {

    @Transactional
    fun registerRecoveryAttempt(userEmail: String, clientIp: String) {

        recoveryAttemptLimiter.checkAndRecord(clientIp)

        val user = userRepository.findByEmail(userEmail)

        if (user == null) {
            logger.warn { "No user found with e-mail [$userEmail], ignoring password recover request" }
            return
        }

        if (user.authProvider == AuthProvider.GOOGLE) {
            logger.warn { "Account [$userEmail] is managed by Google, ignoring password recover request" }
            return
        }

        if (user.isMainAdmin()) {
            logger.warn { "Account [$userEmail] is the main administrator, ignoring password recover request" }
            return
        }

        userRepository.lockById(user.id!!)

        val now = LocalDateTime.now()

        if (passwordRecoverAttemptRepository.existsUnusedValidCreatedAfter(user.id!!, now.minus(MINIMUM_INTERVAL), now)) {
            logger.info { "A recovery was requested recently for [$userEmail], ignoring the new request" }
            return
        }

        val recoverAttempt = passwordRecoverAttemptRepository.insert(PasswordRecoverAttempt(UUID.randomUUID(), user))

        accountMailNotifier.notifyPasswordRecovery(user, recoverAttempt)
    }

    @Transactional
    fun recover(newPassword: String, recoveryToken: UUID, userEmail: String) {

        val attempt = passwordRecoverAttemptRepository.findUnusedByTokenAndUserEmail(recoveryToken, userEmail)
            ?: throw DomainException("Invalid token provided for user [$userEmail]", INVALID_TOKEN)

        if (attempt.validity.isBefore(LocalDateTime.now())) {
            logger.debug { "Recover password token has expired on [${attempt.validity}]" }
            throw DomainException("Invalid token provided for user [$userEmail]", INVALID_TOKEN)
        }

        if (attempt.user.authProvider == AuthProvider.GOOGLE) {
            throw DomainException("Invalid token provided for user [$userEmail]", INVALID_TOKEN)
        }

        if (attempt.user.isMainAdmin()) {
            throw DomainException("Invalid token provided for user [$userEmail]", INVALID_TOKEN)
        }

        userService.updatePassword(attempt.user, newPassword)

        securityNoticeNotifier.notifyPasswordChanged(attempt.user, PasswordChangedBy.RECOVERY)

        attempt.used = true
        passwordRecoverAttemptRepository.update(attempt)
    }

    companion object {
        private val MINIMUM_INTERVAL: Duration = Duration.ofMinutes(5)
    }
}
