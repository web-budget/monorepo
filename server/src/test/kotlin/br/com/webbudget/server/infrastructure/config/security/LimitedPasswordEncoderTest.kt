package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.ServerBusyException
import br.com.webbudget.server.infrastructure.config.SecurityConfiguration
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.security.crypto.password.PasswordEncoder
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class LimitedPasswordEncoderTest {

    private val executor = Executors.newVirtualThreadPerTaskExecutor()

    private val delegate = BlockingPasswordEncoder()

    @AfterEach
    fun stopThreads() {
        executor.shutdownNow()
    }

    @Test
    fun `should run only as many hashes at once as the permits and make the others wait for their turn`() {

        val encoder = LimitedPasswordEncoder(delegate, permits = 2, maxWait = GUARD)

        val results = (1..6).map { index ->
            executor.submit(Callable { if (index % 2 == 0) encoder.encode("password") else encoder.matches("password", "hash") })
        }

        await().atMost(GUARD).until { delegate.calls.get() == 2 && encoder.waitingCalls() == 4 }

        delegate.release.countDown()
        results.forEach { it.get(GUARD.seconds, TimeUnit.SECONDS) }

        assertThat(delegate.calls.get()).isEqualTo(6)
        assertThat(delegate.highestRunning.get()).isEqualTo(2)
    }

    @Test
    fun `should refuse the call that does not get a turn in time, without hashing it`() {

        val encoder = LimitedPasswordEncoder(delegate, permits = 2, maxWait = Duration.ZERO)

        val running = (1..2).map { executor.submit(Callable { encoder.encode("password") }) }

        await().atMost(GUARD).until { delegate.calls.get() == 2 }

        assertThatThrownBy { encoder.encode("password") }.isInstanceOf(ServerBusyException::class.java)
        assertThatThrownBy { encoder.matches("password", "hash") }.isInstanceOf(ServerBusyException::class.java)
        assertThat(delegate.calls.get()).isEqualTo(2)

        delegate.release.countDown()
        running.forEach { it.get(GUARD.seconds, TimeUnit.SECONDS) }

        assertThat(encoder.matches("password", "hash")).isTrue()
    }

    @Test
    fun `should give the turn back when the hash fails`() {

        val failing = object : PasswordEncoder by delegate {
            override fun encode(rawPassword: CharSequence?): String? = throw IllegalStateException("broken")
        }
        val encoder = LimitedPasswordEncoder(failing, permits = 1, maxWait = Duration.ZERO)

        repeat(2) {
            assertThatThrownBy { encoder.encode("password") }.isInstanceOf(IllegalStateException::class.java)
        }
    }

    @Test
    fun `should refuse an interrupted call and keep the thread interrupted`() {

        val encoder = LimitedPasswordEncoder(delegate, permits = 1, maxWait = GUARD)

        Thread.currentThread().interrupt()

        assertThatThrownBy { encoder.encode("password") }.isInstanceOf(ServerBusyException::class.java)
        assertThat(Thread.interrupted()).isTrue()
    }

    @Test
    fun `should allow one hash per processor, and never less than two`() {

        assertThat(LimitedPasswordEncoder.permitsFor(1)).isEqualTo(2)
        assertThat(LimitedPasswordEncoder.permitsFor(16)).isEqualTo(16)
    }

    @Test
    fun `should limit the password encoder of the application`() {

        val encoder = SecurityConfiguration().configurePasswordEncoder(SecurityProperties(bcryptStrength = 4))

        assertThat(encoder).isInstanceOf(LimitedPasswordEncoder::class.java)
        assertThat(encoder.upgradeEncoding(encoder.encode("password"))).isFalse()
    }

    private class BlockingPasswordEncoder : PasswordEncoder {

        val release = CountDownLatch(1)
        val calls = AtomicInteger()
        val highestRunning = AtomicInteger()
        private val running = AtomicInteger()

        override fun encode(rawPassword: CharSequence?): String? {
            hold()
            return "hash"
        }

        override fun matches(rawPassword: CharSequence?, encodedPassword: String?): Boolean {
            hold()
            return true
        }

        private fun hold() {
            highestRunning.accumulateAndGet(running.incrementAndGet(), ::maxOf)
            calls.incrementAndGet()
            check(release.await(GUARD.seconds, TimeUnit.SECONDS)) { "The hash was never released" }
            running.decrementAndGet()
        }
    }

    companion object {
        private val GUARD: Duration = Duration.ofSeconds(30)
    }
}
