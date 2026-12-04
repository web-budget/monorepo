package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.TestPropertySource
import org.springframework.test.context.jdbc.Sql

@Sql("/sql/administration/clear-tables.sql", "/sql/administration/create-user.sql")
@TestPropertySource(properties = ["web-budget.security.recovery-limit.max-attempts=3"])
class ForgotPasswordLimitTest : BaseIntegrationTest() {

    override fun loginBeforeEach() {
        authenticateAnonymously()
    }

    @Test
    fun `should answer too many requests after the limit of recovery requests of one client`() {

        val statuses = (1..6).map { forgotPassword("203.0.113.10", "unknown-$it@webbudget.com.br") }

        assertThat(statuses.take(3)).containsOnly(202)
        assertThat(statuses.drop(3)).containsOnly(429)

        restTestClient.patch()
            .uri("/private/v1/accounts/forgot-password")
            .header("X-Forwarded-For", "203.0.113.10")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"email": "user@webbudget.com.br"}""")
            .exchange()
            .expectStatus().isEqualTo(429)
            .expectBody()
            .jsonPath("$.error").isEqualTo("too_many_recovery_attempts")

        assertThat(greenMail.receivedMessages).isEmpty()
    }

    @Test
    fun `should not throttle another client`() {

        repeat(5) { forgotPassword("203.0.113.20", "unknown@webbudget.com.br") }

        assertThat(forgotPassword("203.0.113.21", "user@webbudget.com.br")).isEqualTo(202)
        assertThat(greenMail.receivedMessages).hasSize(1)
    }

    private fun forgotPassword(clientIp: String, email: String): Int = restTestClient.patch()
        .uri("/private/v1/accounts/forgot-password")
        .header("X-Forwarded-For", clientIp)
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"email": "$email"}""")
        .exchange()
        .returnResult(String::class.java).status.value()
}
