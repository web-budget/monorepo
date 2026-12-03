package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.infrastructure.config.security.IpAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.SecurityProperties
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec

@ActiveProfiles("prod", "railway")
@TestPropertySource(properties = ["web-budget.security.ip-lockout.max-attempts=5"])
class RailwayProxyHeadersTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var securityProperties: SecurityProperties

    @Autowired
    private lateinit var ipAttemptLimiter: IpAttemptLimiter

    @BeforeEach
    fun beAnonymous() {
        authenticateAnonymously()
    }

    @Test
    fun `should lock the visitor behind a proxy chain whose edge address is internal`() {

        val visitor = "198.51.100.21"

        lockOut(visitor)

        postLogin("$visitor, 100.64.0.5").expectStatus().isEqualTo(429)
    }

    @Test
    fun `should lock the visitor behind a proxy chain whose edge address is public`() {

        val visitor = "198.51.100.22"

        lockOut(visitor)

        postLogin("$visitor, 203.0.113.9").expectStatus().isEqualTo(429)
    }

    @Test
    fun `should not be fooled by an address the visitor put at the start of the chain`() {

        val visitor = "198.51.100.23"

        lockOut(visitor)

        postLogin("6.6.6.6, $visitor, 100.64.0.5").expectStatus().isEqualTo(429)
        postLogin("6.6.6.7, $visitor, 203.0.113.9").expectStatus().isEqualTo(429)
    }

    @Test
    fun `should keep the lockouts of different visitors independent`() {

        lockOut("198.51.100.24")

        postLogin("198.51.100.25, 100.64.0.5").expectStatus().isOk
        postLogin("198.51.100.26, 203.0.113.9").expectStatus().isOk
    }

    @Test
    fun `should mark the session cookie as secure when the proxy forwards https`() {

        val cookies = postLogin("198.51.100.27, 100.64.0.5", "https")
            .expectStatus().isOk
            .returnResult(String::class.java)
            .responseHeaders
            .getOrEmpty("Set-Cookie")

        assertThat(cookies).anyMatch { it.startsWith("JSESSIONID=") && it.contains("Secure") }
    }

    private fun lockOut(visitor: String) {
        repeat(securityProperties.ipLockout.maxAttempts) { ipAttemptLimiter.recordFailure(visitor) }
    }

    private fun postLogin(forwardedFor: String, forwardedProtocol: String = "http"): ResponseSpec = restTestClient.post()
        .uri("/private/v1/auth/login")
        .header("X-Forwarded-For", forwardedFor)
        .header("X-Forwarded-Proto", forwardedProtocol)
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"email": "${User.ADMIN_USERNAME}", "password": "$ADMIN_PASSWORD"}""")
        .exchange()
}
