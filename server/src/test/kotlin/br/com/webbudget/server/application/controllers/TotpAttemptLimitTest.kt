package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.infrastructure.config.security.AttemptKeys
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class TotpAttemptLimitTest : BaseTotpTest() {

    @Test
    fun `should lock the pair after too many wrong codes even with the right code`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(TOTP_MAX_ATTEMPTS) {
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        postLogin(EMAIL, PASSWORD, code = codeFor(secret))
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_totp_attempts")
    }

    @Test
    fun `should not lock the same e-mail on another address`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        val lockedAddress = address

        repeat(TOTP_MAX_ATTEMPTS) { totpAttemptLimiter.recordFailure(AttemptKeys.of(EMAIL, lockedAddress)) }

        nextAddress()

        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isOk
    }

    @Test
    fun `should lock the account after too many wrong codes spread over other addresses even with the right code`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(accountMaxAttempts) {
            nextAddress()
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        nextAddress()

        postLogin(EMAIL, PASSWORD, code = codeFor(secret))
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_totp_attempts")
    }

    @Test
    fun `should not lock another account because of the wrong codes of one`() {

        val secret = createTotpUser(EMAIL)
        val otherSecret = createTotpUser(OTHER_EMAIL)
        authenticateAnonymously()

        repeat(accountMaxAttempts) {
            nextAddress()
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret))
        }

        nextAddress()

        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isEqualTo(429)

        nextAddress()

        postLogin(OTHER_EMAIL, PASSWORD, code = codeFor(otherSecret)).expectStatus().isOk
    }

    @Test
    fun `should forget the wrong codes of the account after a right one`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(accountMaxAttempts - 1) {
            nextAddress()
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        nextAddress()
        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isOk

        repeat(accountMaxAttempts - 1) {
            nextAddress()
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        nextAddress()
        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isOk
    }

    @Test
    fun `should let at most the account limit of parallel wrong codes reach the verification`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        val attempts = accountMaxAttempts * 3
        val wrongCode = wrongCodeFor(secret)
        val start = CountDownLatch(1)
        val executor = Executors.newFixedThreadPool(attempts)

        val statuses = (1..attempts).map {
            nextAddress()
            val from = address
            executor.submit<Int> {
                start.await()
                postLogin(EMAIL, PASSWORD, code = wrongCode, from = from).returnResult(String::class.java).status.value()
            }
        }

        start.countDown()

        val results = try {
            statuses.map { it.get(30, TimeUnit.SECONDS) }
        } finally {
            executor.shutdownNow()
        }

        assertThat(results.count { it == 401 }).isLessThanOrEqualTo(accountMaxAttempts)
        assertThat(results.count { it == 429 }).isEqualTo(attempts - results.count { it == 401 })
    }

    @Test
    fun `should let the administration unlock the account by resetting the totp`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(accountMaxAttempts) {
            nextAddress()
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        nextAddress()
        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isEqualTo(429)

        authenticateAs(User.ADMIN_USERNAME, ADMIN_PASSWORD, adminSecret)
        resetTotp(userRepository.findByEmail(EMAIL)!!.externalId!!).expectStatus().isOk
        authenticateAnonymously()

        nextAddress()
        postLogin(EMAIL, PASSWORD).expectStatus().isAccepted
            .expectBody()
            .jsonPath("$.status").isEqualTo("needs_enrollment")

        val newSecret = enroll(EMAIL, PASSWORD)

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${codeFor(newSecret)}"}""")
            .expectStatus().isOk
    }

    @Test
    fun `should lock the confirmation of the enrollment by account across addresses`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        val secret = enroll(EMAIL, PASSWORD)

        repeat(accountMaxAttempts) {
            nextAddress()
            post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${wrongCodeFor(secret)}"}""")
                .expectStatus().isUnauthorized
        }

        nextAddress()

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${codeFor(secret)}"}""")
            .expectStatus().isEqualTo(429)
    }

    @Test
    fun `should not reset the totp counter with a good password`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(TOTP_MAX_ATTEMPTS - 1) {
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        postLogin(EMAIL, PASSWORD).expectStatus().isAccepted

        postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized

        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isEqualTo(429)
    }

    @Test
    fun `should forget the wrong codes of the pair after a right one`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(TOTP_MAX_ATTEMPTS - 1) {
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isOk

        repeat(TOTP_MAX_ATTEMPTS - 1) {
            postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized
        }

        postLogin(EMAIL, PASSWORD, code = codeFor(secret)).expectStatus().isOk
    }

    @Test
    fun `should count the wrong codes against the address as well`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        repeat(IP_MAX_ATTEMPTS - 1) { ipAttemptLimiter.recordFailure(address) }

        postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret)).expectStatus().isUnauthorized

        postLogin(EMAIL, PASSWORD, code = codeFor(secret))
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_login_attempts")
    }

    @Test
    fun `should keep the place of the attempts still being checked on a wrong code`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        val secret = enroll(EMAIL, PASSWORD)
        val pending = List(IP_MAX_ATTEMPTS - 1) { ipAttemptLimiter.reserve(address) }

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${wrongCodeFor(secret)}"}""")
            .expectStatus().isUnauthorized

        post("totp/enroll", """{"email": "$EMAIL", "password": "$PASSWORD"}""")
            .expectStatus().isEqualTo(429)

        pending.forEach { it.close() }
    }

    @Test
    fun `should lock the confirmation of the enrollment after too many wrong codes`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        val secret = enroll(EMAIL, PASSWORD)

        repeat(TOTP_MAX_ATTEMPTS) {
            post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${wrongCodeFor(secret)}"}""")
                .expectStatus().isUnauthorized
        }

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${codeFor(secret)}"}""")
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_totp_attempts")
    }
}
