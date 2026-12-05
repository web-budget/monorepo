package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyRecoveryAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class RecoveryAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) {

    private val tracker = AttemptLockoutTracker(
        maxAttempts = securityProperties.recoveryLimit.maxAttempts,
        baseDuration = securityProperties.recoveryLimit.baseDuration,
        clock = clock,
        failureWindow = securityProperties.recoveryLimit.failureWindow
    )

    fun checkAndRecord(clientIp: String) {

        if (tracker.lockedUntil(clientIp) != null) {
            throw TooManyRecoveryAttemptsException()
        }

        tracker.recordFailure(clientIp)
    }
}
