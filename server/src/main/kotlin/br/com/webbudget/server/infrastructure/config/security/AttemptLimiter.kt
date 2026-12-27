package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.DomainException
import java.time.Clock

abstract class AttemptLimiter(
    lockout: SecurityProperties.LockoutProperties,
    clock: Clock,
    private val tooManyAttempts: () -> DomainException
) {

    private val tracker = AttemptLockoutTracker(lockout, clock)

    fun checkNotLocked(attemptKey: String) {
        if (tracker.lockedUntil(attemptKey) != null) {
            throw tooManyAttempts()
        }
    }

    fun checkAndRecord(attemptKey: String) {
        checkNotLocked(attemptKey)
        recordFailure(attemptKey)
    }

    fun reserve(attemptKey: String): AttemptReservation = tracker.reserve(attemptKey) ?: throw tooManyAttempts()

    fun recordFailure(attemptKey: String) = tracker.recordFailure(attemptKey)

    fun recordSuccess(attemptKey: String) = tracker.recordSuccess(attemptKey)
}
