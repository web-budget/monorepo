package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.PasswordHashProbe
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.infrastructure.config.security.AttemptKeys
import br.com.webbudget.server.infrastructure.config.security.LoginAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.PasswordChangeAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.RegistrationAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.SecurityProperties
import br.com.webbudget.server.utilities.postLogin
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec

class PasswordHashBusyTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var passwordHashProbe: PasswordHashProbe

    @Autowired
    private lateinit var securityProperties: SecurityProperties

    @Autowired
    private lateinit var loginAttemptLimiter: LoginAttemptLimiter

    @Autowired
    private lateinit var registrationAttemptLimiter: RegistrationAttemptLimiter

    @Autowired
    private lateinit var passwordChangeAttemptLimiter: PasswordChangeAttemptLimiter

    @AfterEach
    fun stopRefusingHashes() {
        passwordHashProbe.reset()
    }

    @Test
    fun `should answer a busy login with the time to retry, neither counting it nor clearing the failures`() {

        authenticateAnonymously()
        val address = "203.0.113.70"

        repeat(securityProperties.login.maxAttempts - 1) {
            loginAttemptLimiter.recordFailure(AttemptKeys.of(User.ADMIN_USERNAME, address))
        }

        passwordHashProbe.refuseNextHash()

        assertServerBusy(login(User.ADMIN_USERNAME, address))

        login(User.ADMIN_USERNAME, address).expectStatus().isUnauthorized
        login(User.ADMIN_USERNAME, address).expectStatus().isEqualTo(429)
    }

    @Test
    fun `should not tell whether the e-mail has an account when the login is busy`() {

        authenticateAnonymously()

        passwordHashProbe.refuseNextHash()
        val known = busyBody(login(User.ADMIN_USERNAME, "203.0.113.71"))

        passwordHashProbe.refuseNextHash()
        val unknown = busyBody(login("ghost@webbudget.com.br", "203.0.113.72"))

        assertThat(unknown).isEqualTo(known)
    }

    @Test
    fun `should not use an attempt of a busy registration nor tell whether the e-mail has an account`() {

        authenticateAnonymously()
        val address = "203.0.113.73"

        repeat(securityProperties.registrationLimit.maxAttempts - 1) { registrationAttemptLimiter.checkAndRecord(address) }

        passwordHashProbe.refuseNextHash()
        val unknown = busyBody(register("busy@webbudget.com.br", address))

        passwordHashProbe.refuseNextHash()
        val known = busyBody(register(User.ADMIN_USERNAME, address))

        assertThat(unknown).isEqualTo(known)

        register(User.ADMIN_USERNAME, address).expectStatus().isCreated
        register(User.ADMIN_USERNAME, address).expectStatus().isEqualTo(429)
    }

    @Test
    fun `should not count a busy change of the own password as a wrong one`() {

        val user = createLoginUser(EMAIL, TEST_PASSWORD, "REGISTRATION")
        authenticateAs(EMAIL, TEST_PASSWORD)

        repeat(securityProperties.passwordChange.maxAttempts - 1) {
            passwordChangeAttemptLimiter.recordFailure(user.externalId.toString())
        }

        passwordHashProbe.refuseNextHash()

        assertServerBusy(changePassword(TEST_PASSWORD))

        changePassword("wrong-password").expectStatus().isBadRequest
        changePassword("wrong-password").expectStatus().isEqualTo(429)
    }

    private fun assertServerBusy(response: ResponseSpec) {
        response.expectStatus().isEqualTo(503)
            .expectHeader().valueEquals(HttpHeaders.RETRY_AFTER, "5")
            .expectBody()
            .jsonPath("$.error").isEqualTo("server_busy")
    }

    private fun busyBody(response: ResponseSpec): String = String(
        response.expectStatus().isEqualTo(503).expectBody().returnResult().responseBody!!
    )

    private fun login(email: String, address: String): ResponseSpec =
        restTestClient.postLogin(email, "wrong-password", mapOf("X-Forwarded-For" to address))

    private fun register(email: String, address: String) = restTestClient.post()
        .uri("/private/v1/auth/register")
        .header("X-Forwarded-For", address)
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"name": "Busy user", "email": "$email", "password": "$TEST_PASSWORD"}""")
        .exchange()

    private fun changePassword(currentPassword: String) = restTestClient.patch()
        .uri("/private/v1/auth/password")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"currentPassword": "$currentPassword", "newPassword": "another-password"}""")
        .exchange()

    companion object {
        private const val EMAIL = "busy-password@webbudget.com.br"
    }
}
