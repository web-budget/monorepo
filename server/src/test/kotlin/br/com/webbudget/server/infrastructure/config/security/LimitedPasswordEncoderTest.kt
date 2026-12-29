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
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class LimitedPasswordEncoderTest {

    private val executor = Executors.newVirtualThreadPerTaskExecutor()

    private val delegate = BlockingPasswordEncoder()

    private val busyDelegate = BusyPasswordEncoder()

    @AfterEach
    fun stopThreads() {
        busyDelegate.release.set(true)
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

        val broken = IllegalStateException("broken")
        val failing = object : PasswordEncoder by delegate {
            override fun encode(rawPassword: CharSequence?): String? = throw broken
        }
        val encoder = LimitedPasswordEncoder(failing, permits = 1, maxWait = Duration.ZERO)

        repeat(2) {
            assertThatThrownBy { encoder.encode("password") }.isSameAs(broken)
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
    fun `should keep other virtual threads running while the hashes take every processor`() {

        val permits = LimitedPasswordEncoder.permitsFor(Runtime.getRuntime().availableProcessors())
        val encoder = LimitedPasswordEncoder(busyDelegate, permits, maxWait = Duration.ofMillis(100))

        val running = (1..permits).map { executor.submit(Callable { encoder.encode("password") }) }

        await().atMost(GUARD).until { busyDelegate.calls.get() == permits }

        val other = executor.submit(Callable { "ran" })

        assertThat(other.get(PROBE_GUARD.seconds, TimeUnit.SECONDS)).isEqualTo("ran")

        val refused = executor.submit(Callable { encoder.matches("password", "hash") })

        assertThatThrownBy { refused.get(PROBE_GUARD.seconds, TimeUnit.SECONDS) }
            .hasCauseInstanceOf(ServerBusyException::class.java)
        assertThat(busyDelegate.calls.get()).isEqualTo(permits)

        busyDelegate.release.set(true)
        running.forEach { it.get(GUARD.seconds, TimeUnit.SECONDS) }
    }

    @Test
    fun `should keep the turn taken until the hash of an interrupted call ends`() {

        val encoder = LimitedPasswordEncoder(busyDelegate, permits = 1, maxWait = Duration.ZERO)
        val outcome = CompletableFuture<Pair<Throwable?, Boolean>>()

        val caller = Thread.ofVirtual().start {
            val failure = runCatching { encoder.encode("password") }.exceptionOrNull()
            outcome.complete(failure to Thread.currentThread().isInterrupted)
        }

        await().atMost(GUARD).until { busyDelegate.calls.get() == 1 }
        caller.interrupt()

        val (failure, interrupted) = outcome.get(PROBE_GUARD.seconds, TimeUnit.SECONDS)

        assertThat(failure).isInstanceOf(ServerBusyException::class.java)
        assertThat(interrupted).isTrue()
        assertThatThrownBy { encoder.encode("password") }.isInstanceOf(ServerBusyException::class.java)

        busyDelegate.release.set(true)

        await().atMost(GUARD).ignoreException(ServerBusyException::class.java)
            .until { encoder.encode("password") == "hash" }
    }

    @Test
    fun `should hash on a platform thread that does not keep the server from stopping`() {

        val hashThread = CompletableFuture<Thread>()
        val recording = object : PasswordEncoder by delegate {
            override fun encode(rawPassword: CharSequence?): String {
                hashThread.complete(Thread.currentThread())
                return "hash"
            }
        }
        val encoder = LimitedPasswordEncoder(recording, permits = 1, maxWait = GUARD)

        executor.submit(Callable { encoder.encode("password") }).get(GUARD.seconds, TimeUnit.SECONDS)

        assertThat(hashThread.join().isVirtual).isFalse()
        assertThat(hashThread.join().isDaemon).isTrue()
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

    private class BusyPasswordEncoder : PasswordEncoder {

        val release = AtomicBoolean()
        val calls = AtomicInteger()

        override fun encode(rawPassword: CharSequence?): String {
            spin()
            return "hash"
        }

        override fun matches(rawPassword: CharSequence?, encodedPassword: String?): Boolean {
            spin()
            return true
        }

        private fun spin() {
            calls.incrementAndGet()
            val deadline = System.nanoTime() + GUARD.toNanos()
            while (!release.get()) {
                check(System.nanoTime() < deadline) { "The hash was never released" }
                Thread.onSpinWait()
            }
        }
    }

    companion object {
        private val GUARD: Duration = Duration.ofSeconds(30)
        private val PROBE_GUARD: Duration = Duration.ofSeconds(10)
    }
}
