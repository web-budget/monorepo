package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyTotpAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class TotpAccountAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) {

    private val tracker = AttemptLockoutTracker(
        maxAttempts = securityProperties.totp.accountLockout.maxAttempts,
        baseDuration = securityProperties.totp.accountLockout.baseDuration,
        clock = clock,
        failureWindow = securityProperties.totp.accountLockout.failureWindow
    )

    fun acquire(accountKey: String) {
        if (!tracker.tryAcquire(accountKey)) {
            throw TooManyTotpAttemptsException()
        }
    }

    fun release(accountKey: String) = tracker.release(accountKey)

    fun recordFailure(accountKey: String) = tracker.recordFailure(accountKey)

    fun recordSuccess(accountKey: String) = tracker.recordSuccess(accountKey)

    fun clearFailures(accountKey: String) = tracker.clearFailures(accountKey)
}
