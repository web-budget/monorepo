package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.ServerBusyException
import org.springframework.security.crypto.password.PasswordEncoder
import java.time.Duration
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

class LimitedPasswordEncoder(
    private val delegate: PasswordEncoder,
    permits: Int,
    private val maxWait: Duration
) : PasswordEncoder {

    private val slots = Semaphore(permits, true)

    override fun encode(rawPassword: CharSequence?): String? = inSlot { delegate.encode(rawPassword) }

    override fun matches(rawPassword: CharSequence?, encodedPassword: String?): Boolean =
        inSlot { delegate.matches(rawPassword, encodedPassword) }

    override fun upgradeEncoding(encodedPassword: String?): Boolean = delegate.upgradeEncoding(encodedPassword)

    internal fun waitingCalls(): Int = slots.queueLength

    private fun <T> inSlot(hash: () -> T): T {

        takeSlot()

        try {
            return hash()
        } finally {
            slots.release()
        }
    }

    private fun takeSlot() {

        val taken = try {
            slots.tryAcquire(maxWait.toNanos(), TimeUnit.NANOSECONDS)
        } catch (exception: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        }

        if (!taken) {
            throw ServerBusyException()
        }
    }

    companion object {

        private const val MINIMUM_PERMITS = 2

        fun permitsFor(processors: Int): Int = maxOf(MINIMUM_PERMITS, processors)
    }
}
