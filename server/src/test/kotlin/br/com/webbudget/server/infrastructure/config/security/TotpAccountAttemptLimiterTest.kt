package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyTotpAttemptsException
import br.com.webbudget.server.utilities.MutableClock
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatCode
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.Duration

class TotpAccountAttemptLimiterTest {

    private val clock = MutableClock()

    private val limiter = TotpAccountAttemptLimiter(
        SecurityProperties(
            totp = SecurityProperties.TotpProperties(
                accountLockout = SecurityProperties.LockoutProperties(
                    maxAttempts = MAX_ATTEMPTS,
                    baseDuration = BASE_DURATION,
                    failureWindow = FAILURE_WINDOW
                )
            )
        ),
        clock
    )

    @Test
    fun `should lock the account on the maximum of wrong codes and unlock when the duration ends`() {

        repeat(MAX_ATTEMPTS) { limiter.recordFailure(ACCOUNT) }

        assertThatThrownBy { limiter.checkNotLocked(ACCOUNT) }.isInstanceOf(TooManyTotpAttemptsException::class.java)

        clock.advance(BASE_DURATION.plusSeconds(1))

        assertThatCode { limiter.checkNotLocked(ACCOUNT) }.doesNotThrowAnyException()
    }

    @Test
    fun `should not lock before the maximum and keep the accounts apart`() {

        repeat(MAX_ATTEMPTS - 1) { limiter.recordFailure(ACCOUNT) }

        assertThatCode { limiter.checkNotLocked(ACCOUNT) }.doesNotThrowAnyException()

        limiter.recordFailure(ACCOUNT)

        assertThatCode { limiter.checkNotLocked(OTHER_ACCOUNT) }.doesNotThrowAnyException()
    }

    @Test
    fun `should forget the wrong codes after a success`() {

        repeat(MAX_ATTEMPTS - 1) { limiter.recordFailure(ACCOUNT) }
        limiter.recordSuccess(ACCOUNT)
        repeat(MAX_ATTEMPTS - 1) { limiter.recordFailure(ACCOUNT) }

        assertThatCode { limiter.checkNotLocked(ACCOUNT) }.doesNotThrowAnyException()
    }

    @Test
    fun `should forget the wrong codes that are older than the failure window`() {

        repeat(MAX_ATTEMPTS - 1) { limiter.recordFailure(ACCOUNT) }

        clock.advance(FAILURE_WINDOW.plusSeconds(1))

        limiter.recordFailure(ACCOUNT)

        assertThatCode { limiter.checkNotLocked(ACCOUNT) }.doesNotThrowAnyException()
    }

    @Test
    fun `should default to ten wrong codes in fifteen minutes`() {

        val defaults = SecurityProperties().totp.accountLockout

        assertThat(defaults.maxAttempts).isEqualTo(10)
        assertThat(defaults.failureWindow).isEqualTo(Duration.ofMinutes(15))
    }

    companion object {
        private const val MAX_ATTEMPTS = 4
        private const val ACCOUNT = "9f1c1d3e-0000-4000-8000-000000000001"
        private const val OTHER_ACCOUNT = "9f1c1d3e-0000-4000-8000-000000000002"
        private val BASE_DURATION: Duration = Duration.ofMinutes(15)
        private val FAILURE_WINDOW: Duration = Duration.ofMinutes(15)
    }
}
