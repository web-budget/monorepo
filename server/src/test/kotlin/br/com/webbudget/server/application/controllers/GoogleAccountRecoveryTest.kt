package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.TotpAndGoogleEnabled
import br.com.webbudget.server.domain.entities.administration.AuthProvider
import br.com.webbudget.server.domain.entities.administration.PasswordRecoverAttempt
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.config.security.GoogleLoginSuccessHandler
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.user.DefaultOAuth2User
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.util.UUID

@TotpAndGoogleEnabled
class GoogleAccountRecoveryTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var successHandler: GoogleLoginSuccessHandler

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var userService: UserService

    @Autowired
    private lateinit var passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository

    @Autowired
    private lateinit var dsl: DSLContext

    override fun loginBeforeEach() {
        authenticateAnonymously()
    }

    @AfterEach
    fun removeGoogleAccount() {
        SecurityContextHolder.clearContext()
        userRepository.findByEmailIgnoreCase(EMAIL)?.let { userService.deleteAccount(it) }
    }

    @Test
    fun `should not send nor record a recovery for a google account`() {

        signInWithGoogle()
        SecurityContextHolder.clearContext()
        greenMail.purgeEmailFromAllMailboxes()

        patch("forgot-password", """{"email": "$EMAIL"}""").expectStatus().isAccepted

        assertThat(greenMail.receivedMessages).isEmpty()
        assertThat(passwordRecoverAttemptRepository.findByUserEmail(EMAIL)).isEmpty()
    }

    @Test
    fun `should refuse the recovery token of a google account and keep it without a local password`() {

        signInWithGoogle()
        SecurityContextHolder.clearContext()

        val google = userRepository.findByEmail(EMAIL)!!
        assertThat(google.authProvider).isEqualTo(AuthProvider.GOOGLE)

        val attempt = passwordRecoverAttemptRepository.insert(PasswordRecoverAttempt(UUID.randomUUID(), google))

        patch("recover-password", """{"email": "$EMAIL", "token": "${attempt.token}", "password": "N3w-Passw0rd-xyz"}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-token")

        assertThat(dsl.select(USERS.PASSWORD).from(USERS).where(USERS.EMAIL.eq(EMAIL)).fetchSingle(USERS.PASSWORD)).isNull()
        assertThat(passwordRecoverAttemptRepository.findByUserEmail(EMAIL).single().used).isFalse()
    }

    private fun signInWithGoogle() {

        val attributes = mapOf<String, Any>(
            "placeholder" to "value",
            "sub" to "sub-recovery",
            "email" to EMAIL,
            "name" to "Google Person",
            "email_verified" to true
        )
        val authorities = listOf(SimpleGrantedAuthority("OAUTH2_USER"))
        val authentication = OAuth2AuthenticationToken(DefaultOAuth2User(authorities, attributes, "placeholder"), authorities, "google")
        val request = MockHttpServletRequest().apply { session = MockHttpSession() }

        successHandler.onAuthenticationSuccess(request, MockHttpServletResponse(), authentication)
    }

    private fun patch(path: String, body: String): ResponseSpec = restTestClient.patch()
        .uri("/private/v1/accounts/$path")
        .contentType(MediaType.APPLICATION_JSON)
        .body(body)
        .exchange()

    companion object {
        private const val EMAIL = "g-recovery@example.test"
    }
}
