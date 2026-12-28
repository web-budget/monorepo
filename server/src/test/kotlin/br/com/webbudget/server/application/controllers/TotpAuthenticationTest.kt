package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.jooq.administration.tables.references.TRUSTED_DEVICES
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDateTime
import java.util.UUID

class TotpAuthenticationTest : BaseTotpTest() {

    @Test
    fun `should tell on the session that the totp is on and that the installation asks for it`() {

        restTestClient.get()
            .uri("/private/v1/auth/session")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.totpEnabled").isEqualTo(true)
            .jsonPath("$.totpRequired").isEqualTo(true)
    }

    @Test
    fun `should ask a user without totp to enroll before any session exists`() {

        createLoginUser(EMAIL, PASSWORD)
        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD)
            .expectStatus().isAccepted
            .expectHeader().doesNotExist("Set-Cookie")
            .expectBody()
            .jsonPath("$.status").isEqualTo("needs_enrollment")
    }

    @Test
    fun `should ask for the code after the password and open the session only with a valid one`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD)
            .expectStatus().isAccepted
            .expectHeader().doesNotExist("Set-Cookie")
            .expectBody()
            .jsonPath("$.status").isEqualTo("needs_totp")

        postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret))
            .expectStatus().isUnauthorized
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid_totp_code")

        postLogin(EMAIL, PASSWORD, code = codeFor(secret))
            .expectStatus().isOk
            .expectHeader().values("Set-Cookie") { cookies -> assertThat(cookies.any { it.startsWith("JSESSIONID=") }).isTrue() }
            .expectBody()
            .jsonPath("$.email").isEqualTo(EMAIL)
    }

    @Test
    fun `should not ask for the code when the password is wrong`() {

        createTotpUser(EMAIL)
        authenticateAnonymously()

        postLogin(EMAIL, "wrong-password")
            .expectStatus().isUnauthorized
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-credentials")
    }

    @Test
    fun `should not trust the device unless the user asks for it`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD, code = codeFor(secret))
            .expectStatus().isOk
            .expectHeader().values("Set-Cookie") { cookies -> assertThat(cookies.none { it.startsWith("trusted_device=") }).isTrue() }

        assertThat(trustedDeviceCount()).isZero()
    }

    @Test
    fun `should skip the code on a trusted device and keep only the hash of the token`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        val cookie = trustDevice(EMAIL, secret)

        assertThat(cookie).containsIgnoringCase("HttpOnly")
        assertThat(cookie).containsIgnoringCase("SameSite=Lax")
        assertThat(cookie).contains("Path=/private/v1/auth")
        assertThat(cookie).containsIgnoringCase("Max-Age=2592000")

        val token = cookieToken(cookie)
        val storedHash = dsl.select(TRUSTED_DEVICES.TOKEN_HASH).from(TRUSTED_DEVICES).fetchSingle(TRUSTED_DEVICES.TOKEN_HASH)!!

        assertThat(storedHash).hasSize(64).isNotEqualTo(token)
        assertThat(dsl.select(TRUSTED_DEVICES.LABEL).from(TRUSTED_DEVICES).fetchSingle(TRUSTED_DEVICES.LABEL)).isEqualTo("Firefox · Linux")

        postLogin(EMAIL, PASSWORD, deviceToken = token).expectStatus().isOk
    }

    @Test
    fun `should still ask for the code when the device cookie belongs to another user`() {

        val secret = createTotpUser(EMAIL)
        createTotpUser(OTHER_EMAIL)
        authenticateAnonymously()

        val token = cookieToken(trustDevice(EMAIL, secret))

        postLogin(OTHER_EMAIL, PASSWORD, deviceToken = token)
            .expectStatus().isAccepted
            .expectBody()
            .jsonPath("$.status").isEqualTo("needs_totp")
    }

    @Test
    fun `should still ask for the code when the device cookie is unknown or expired`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD, deviceToken = "an-unknown-token").expectStatus().isAccepted

        val token = cookieToken(trustDevice(EMAIL, secret))

        dsl.update(TRUSTED_DEVICES).set(TRUSTED_DEVICES.EXPIRES_ON, LocalDateTime.now().minusDays(1)).execute()

        postLogin(EMAIL, PASSWORD, deviceToken = token).expectStatus().isAccepted
    }

    @Test
    fun `should still ask for the wrong code on a device that is not trusted`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD, code = wrongCodeFor(secret), trustDevice = true)
            .expectStatus().isUnauthorized
            .expectHeader().doesNotExist("Set-Cookie")

        assertThat(trustedDeviceCount()).isZero()
    }

    @Test
    fun `should list and revoke the trusted devices of the session user`() {

        val secret = createTotpUser(EMAIL)
        createTotpUser(OTHER_EMAIL)
        authenticateAnonymously()

        val token = cookieToken(trustDevice(EMAIL, secret))
        trustDevice(EMAIL, secret)
        trustDevice(OTHER_EMAIL, otherSecret())

        authenticateAs(EMAIL, PASSWORD, secret)

        restTestClient.get()
            .uri("$AUTH_URL/trusted-devices")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(2)
            .jsonPath("$[0].label").isEqualTo("Firefox · Linux")
            .jsonPath("$[0].id").isNotEmpty
            .jsonPath("$[0].expiresOn").isNotEmpty
            .jsonPath("$[0].tokenHash").doesNotExist()

        val deviceId = dsl.select(TRUSTED_DEVICES.EXTERNAL_ID)
            .from(TRUSTED_DEVICES)
            .where(TRUSTED_DEVICES.ID_USER.eq(userId(EMAIL)))
            .fetch(TRUSTED_DEVICES.EXTERNAL_ID)
            .first()

        restTestClient.delete().uri("$AUTH_URL/trusted-devices/$deviceId").exchange().expectStatus().isOk

        restTestClient.get().uri("$AUTH_URL/trusted-devices").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(1)

        restTestClient.delete().uri("$AUTH_URL/trusted-devices/${UUID.randomUUID()}").exchange().expectStatus().isNotFound

        restTestClient.delete().uri("$AUTH_URL/trusted-devices").exchange().expectStatus().isOk

        restTestClient.get().uri("$AUTH_URL/trusted-devices").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(0)

        assertThat(trustedDeviceCount()).isEqualTo(1)
        assertThat(token).isNotEmpty()
    }

    @Test
    fun `should not let a user revoke the device of someone else`() {

        createTotpUser(EMAIL)
        val secret = createTotpUser(OTHER_EMAIL)
        authenticateAnonymously()

        trustDevice(OTHER_EMAIL, secret)

        val deviceId = dsl.select(TRUSTED_DEVICES.EXTERNAL_ID).from(TRUSTED_DEVICES).fetchSingle(TRUSTED_DEVICES.EXTERNAL_ID)

        val ownSecret = dsl.select(USERS.TOTP_SECRET).from(USERS).where(USERS.EMAIL.eq(EMAIL)).fetchSingle(USERS.TOTP_SECRET)!!
        authenticateAs(EMAIL, PASSWORD, ownSecret)

        restTestClient.delete().uri("$AUTH_URL/trusted-devices/$deviceId").exchange().expectStatus().isNotFound

        assertThat(trustedDeviceCount()).isEqualTo(1)
    }

    @Test
    fun `should require a session to list the trusted devices`() {

        authenticateAnonymously()

        restTestClient.get().uri("$AUTH_URL/trusted-devices").exchange().expectStatus().isUnauthorized
    }

    @Test
    fun `should delete a user that has trusted devices`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        trustDevice(EMAIL, secret)

        userService.deleteAccount(userRepository.findByEmail(EMAIL)!!)

        assertThat(userRepository.findByEmail(EMAIL)).isNull()
        assertThat(trustedDeviceCount()).isZero()
    }
}
