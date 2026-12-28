package br.com.webbudget.server.application.controllers

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType

class TotpEnrollmentTest : BaseTotpTest() {

    @Test
    fun `should enroll with a qr code and keep the totp off until the first code is confirmed`() {

        val user = createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        val secret = enroll(EMAIL, PASSWORD)

        assertThat(storedSecret(user)).isEqualTo(secret)
        assertThat(totpEnabled(user)).isFalse()

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${wrongCodeFor(secret)}"}""")
            .expectStatus().isUnauthorized
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid_totp_code")

        assertThat(totpEnabled(user)).isFalse()

        var sessionCookie = ""

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${codeFor(secret)}"}""")
            .expectStatus().isOk
            .expectHeader().values("Set-Cookie") { cookies -> sessionCookie = cookies.first { it.startsWith("JSESSIONID=") } }
            .expectBody()
            .jsonPath("$.email").isEqualTo(EMAIL)
            .jsonPath("$.totpEnabled").isEqualTo(true)

        assertThat(totpEnabled(user)).isTrue()

        sessionCookies.header = sessionCookie.substringBefore(";")

        restTestClient.get()
            .uri("$AUTH_URL/session")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.email").isEqualTo(EMAIL)
            .jsonPath("$.totpEnabled").isEqualTo(true)
    }

    @Test
    fun `should answer the qr code as a png image`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        post("totp/enroll", """{"email": "$EMAIL", "password": "$PASSWORD"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.secretKey").isNotEmpty
            .jsonPath("$.qrCodeDataUri").value<String> { assertThat(it).startsWith("data:image/png;base64,") }
    }

    @Test
    fun `should refuse to enroll or confirm when the totp is already enabled`() {

        createTotpUser(EMAIL)
        authenticateAnonymously()

        post("totp/enroll", """{"email": "$EMAIL", "password": "$PASSWORD"}""")
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.error").isEqualTo("totp_already_enabled")

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "123456"}""")
            .expectStatus().isEqualTo(409)
    }

    @Test
    fun `should refuse to enroll with the wrong password`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        post("totp/enroll", """{"email": "$EMAIL", "password": "wrong-password"}""")
            .expectStatus().isUnauthorized
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-credentials")
    }

    @Test
    fun `should refuse to confirm a totp that was never started`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "123456"}""")
            .expectStatus().isUnauthorized
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid_totp_code")
    }

    @Test
    fun `should replace the secret of an enrollment that was never confirmed`() {

        val user = createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        val first = enroll(EMAIL, PASSWORD)
        val second = enroll(EMAIL, PASSWORD)

        assertThat(second).isNotEqualTo(first)
        assertThat(storedSecret(user)).isEqualTo(second)
    }

    @Test
    fun `should compare the password of the enrollment without holding a connection`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()
        passwordHashProbe.reset()

        val secret = enroll(EMAIL, PASSWORD)

        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD", "code": "${codeFor(secret)}"}""")
            .expectStatus().isOk

        assertThat(passwordHashProbe.hashes()).isPositive()
        assertThat(passwordHashProbe.hashesHoldingAConnection()).isZero()
    }

    @Test
    fun `should refuse the enrollment of an address that reached its limit`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        repeat(IP_MAX_ATTEMPTS) { ipAttemptLimiter.recordFailure(address) }

        post("totp/enroll", """{"email": "$EMAIL", "password": "$PASSWORD"}""")
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_login_attempts")
    }

    @Test
    fun `should refuse an enrollment request without the required fields`() {

        authenticateAnonymously()

        post("totp/enroll", """{"email": "not-an-email"}""").expectStatus().isEqualTo(422)
        post("totp/verify", """{"email": "$EMAIL", "password": "$PASSWORD"}""").expectStatus().isEqualTo(422)
    }

    @Test
    fun `should require the csrf token on the enrollment`() {

        authenticateAnonymously()

        restTestClient.post()
            .uri("$AUTH_URL/totp/enroll")
            .header("X-Test-Skip-Csrf-Token", "true")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"email": "$EMAIL", "password": "$PASSWORD"}""")
            .exchange()
            .expectStatus().isForbidden
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-csrf-token")
    }

}
