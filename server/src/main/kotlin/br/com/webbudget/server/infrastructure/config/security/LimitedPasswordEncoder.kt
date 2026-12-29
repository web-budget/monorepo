package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.ServerBusyException
import org.springframework.security.crypto.password.PasswordEncoder
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.Semaphore
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

class LimitedPasswordEncoder(
    private val delegate: PasswordEncoder,
    permits: Int,
    private val maxWait: Duration
) : PasswordEncoder {

    private val slots = Semaphore(permits, true)

    private val hashThreads = (Executors.newFixedThreadPool(
        permits,
        Thread.ofPlatform().daemon().name("password-hash-", 0).factory()
    ) as ThreadPoolExecutor).apply { prestartAllCoreThreads() }

    override fun encode(rawPassword: CharSequence?): String? = inSlot { delegate.encode(rawPassword) }

    override fun matches(rawPassword: CharSequence?, encodedPassword: String?): Boolean =
        inSlot { delegate.matches(rawPassword, encodedPassword) }

    override fun upgradeEncoding(encodedPassword: String?): Boolean = delegate.upgradeEncoding(encodedPassword)

    internal fun waitingCalls(): Int = slots.queueLength

    private fun <T> inSlot(hash: () -> T): T {

        takeSlot()

        val result = hashThreads.submit(
            Callable {
                try {
                    hash()
                } finally {
                    slots.release()
                }
            }
        )

        return await(result)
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

    private fun <T> await(result: Future<T>): T =
        try {
            result.get()
        } catch (exception: InterruptedException) {
            Thread.currentThread().interrupt()
            throw ServerBusyException()
        } catch (exception: ExecutionException) {
            throw exception.cause ?: exception
        }

    companion object {

        private const val MINIMUM_PERMITS = 2

        fun permitsFor(processors: Int): Int = maxOf(MINIMUM_PERMITS, processors)
    }
}
