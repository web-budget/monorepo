package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.DemoModeEnabled
import br.com.webbudget.server.domain.entities.administration.AuthProvider
import br.com.webbudget.server.domain.entities.administration.Language
import br.com.webbudget.server.domain.entities.administration.MailSecurity
import br.com.webbudget.server.domain.entities.administration.MailSettings
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.entities.administration.UserStatus
import br.com.webbudget.server.domain.security.CurrentUser
import br.com.webbudget.server.domain.mail.MailMessage
import br.com.webbudget.server.domain.mail.MailSender
import br.com.webbudget.server.domain.services.administration.RecoverPasswordService
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.config.security.GoogleLoginSuccessHandler
import br.com.webbudget.server.infrastructure.config.security.GoogleLinkTokenStore
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.MailSettingsRepository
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
import org.springframework.security.core.context.SecurityContext
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.user.DefaultOAuth2User
import org.springframework.security.web.context.HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec

@DemoModeEnabled
class DemoModeTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var mailSender: MailSender

    @Autowired
    private lateinit var mailSettingsRepository: MailSettingsRepository

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var googleLinkTokenStore: GoogleLinkTokenStore

    @Autowired
    private lateinit var recoverPasswordService: RecoverPasswordService

    @Autowired
    private lateinit var passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository

    @Autowired
    private lateinit var googleLoginSuccessHandler: GoogleLoginSuccessHandler

    @Autowired
    private lateinit var userService: UserService

    @Autowired
    private lateinit var dsl: DSLContext

    private val visitorEmails = mutableListOf<String>()

    override fun saveGreenMailSettings() = Unit

    @AfterEach
    fun forgetTheVisitors() {
        SecurityContextHolder.clearContext()
        visitorEmails.mapNotNull { userRepository.findByEmailIgnoreCase(it) }.forEach { userService.deleteAccount(it) }
        visitorEmails.clear()
    }

    @Test
    fun `should tell the client that the demonstration mode is on, before and after the login`() {

        authenticateAnonymously()

        restTestClient.get()
            .uri("$AUTH_URL/config")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.demoModeEnabled").isEqualTo(true)

        authenticateAs(User.ADMIN_USERNAME, ADMIN_PASSWORD)

        restTestClient.get()
            .uri("$AUTH_URL/session")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.demoModeEnabled").isEqualTo(true)
    }

    @Test
    fun `should keep the mail settings readable and refuse to save, enable and test them`() {

        restTestClient.get()
            .uri(MAIL_SETTINGS_URL)
            .exchange()
            .expectStatus().isOk

        assertRefused(
            send(
                "PUT",
                MAIL_SETTINGS_URL,
                """{"host": "localhost", "port": 25, "security": "NONE", "fromAddress": "demo@webbudget.com.br"}"""
            )
        )
        assertRefused(send("PATCH", "$MAIL_SETTINGS_URL/enabled", """{"enabled": false}"""))
        assertRefused(send("POST", "$MAIL_SETTINGS_URL/test", """{"recipient": "visitor@example.com"}"""))
    }

    @Test
    fun `should send nothing even with the mail server saved and enabled`() {

        mailSettingsRepository.updateServer(
            MailSettings(
                host = "127.0.0.1",
                port = greenMail.smtp.port,
                security = MailSecurity.NONE,
                fromAddress = MAIL_FROM_ADDRESS
            ),
            clearPassword = true
        )
        mailSettingsRepository.updateEnabled(true)

        mailSender.send(MailMessage(to = listOf("visitor@example.com"), templateName = "mail-test", locale = Language.PT_BR.locale))

        assertThat(mailSettingsRepository.find().isConfigured()).isTrue()
        assertThat(greenMail.receivedMessages).isEmpty()
    }

    @Test
    fun `should keep the instance settings readable and refuse to save them`() {

        restTestClient.get()
            .uri(INSTANCE_SETTINGS_URL)
            .exchange()
            .expectStatus().isOk

        assertRefused(send("PUT", INSTANCE_SETTINGS_URL, """{"reserveMonths": 12}"""))
    }

    @Test
    fun `should refuse every change to the protected account`() {

        val secondAdminEmail = "second-admin@webbudget.com.br"
        createLoginUser(secondAdminEmail, TEST_PASSWORD, "ADMINISTRATION", "REGISTRATION", "FINANCIAL", "DASHBOARDS")
        authenticateAs(secondAdminEmail, TEST_PASSWORD)

        val protectedId = userRepository.findByEmail(User.ADMIN_USERNAME)!!.externalId!!

        assertRefused(
            send(
                "PUT",
                "$USERS_URL/$protectedId",
                """{"active": true, "name": "Administrador", "defaultLanguage": "PT_BR", "roles": ["REGISTRATION"]}"""
            )
        )
        assertRefused(send("PATCH", "$USERS_URL/$protectedId/block"))
        assertRefused(send("PATCH", "$USERS_URL/$protectedId/update-password", """{"temporary": false, "password": "new-password"}"""))
        assertRefused(send("PATCH", "$USERS_URL/$protectedId/totp-reset"))
        assertRefused(send("DELETE", "$USERS_URL/$protectedId"))

        assertThat(userRepository.findByEmail(User.ADMIN_USERNAME)!!.roleNames()).hasSize(4)
    }

    @Test
    fun `should keep the other accounts under the normal flow`() {

        val visitor = createLoginUser("visitor@webbudget.com.br", TEST_PASSWORD, "REGISTRATION")

        send("PATCH", "$USERS_URL/${visitor.externalId}/block").expectStatus().isOk

        send("PATCH", "$USERS_URL/${visitor.externalId}/unblock").expectStatus().isOk

        send(
            "PATCH",
            "$USERS_URL/${visitor.externalId}/update-password",
            """{"temporary": false, "password": "another-password"}"""
        ).expectStatus().isOk
    }

    @Test
    fun `should refuse the protected account to change the password and to start the totp, but allow the profile`() {

        send("PATCH", "$AUTH_URL/password", """{"currentPassword": "$ADMIN_PASSWORD", "newPassword": "new-password"}""")
            .let(::assertRefused)

        send("POST", "$AUTH_URL/totp/enroll", """{"email": "${User.ADMIN_USERNAME}", "password": "$ADMIN_PASSWORD"}""")
            .let(::assertRefused)

        send("POST", "$AUTH_URL/totp/verify", """{"email": "${User.ADMIN_USERNAME}", "password": "$ADMIN_PASSWORD", "code": "123456"}""")
            .let(::assertRefused)

        send("PATCH", "$AUTH_URL/profile", """{"name": "Administrador"}""").expectStatus().isOk

        send("PATCH", "$AUTH_URL/language", """{"language": "PT_BR"}""").expectStatus().isOk

        send("PATCH", "$AUTH_URL/due-date-notices", """{"enabled": true}""").expectStatus().isOk
    }

    @Test
    fun `should let a regular account change its own password`() {

        val email = "regular@webbudget.com.br"
        createLoginUser(email, TEST_PASSWORD, "REGISTRATION")
        authenticateAs(email, TEST_PASSWORD)

        send("PATCH", "$AUTH_URL/password", """{"currentPassword": "$TEST_PASSWORD", "newPassword": "new-password"}""")
            .expectStatus().isNoContent
    }

    @Test
    fun `should refuse to recover the password of the protected account`() {

        recoverPasswordService.registerRecoveryAttempt(User.ADMIN_USERNAME)
        val protectedId = userRepository.findByEmail(User.ADMIN_USERNAME)!!.id!!
        val attempt = passwordRecoverAttemptRepository.findByUserEmail(User.ADMIN_USERNAME).first()

        authenticateAnonymously()

        try {
            assertRefused(
                send(
                    "PATCH",
                    "/private/v1/accounts/recover-password",
                    """{"email": "${User.ADMIN_USERNAME}", "token": "${attempt.token}", "password": "recovered-password"}"""
                )
            )

            assertThat(passwordRecoverAttemptRepository.findByUserEmail(User.ADMIN_USERNAME).first().used).isFalse()
        } finally {
            passwordRecoverAttemptRepository.deleteByUserId(protectedId)
        }
    }

    @Test
    fun `should refuse to link the google account to the protected account`() {

        val adminExternalId = userRepository.findByEmail(User.ADMIN_USERNAME)!!.externalId!!
        val linkToken = googleLinkTokenStore.issue(adminExternalId, "google-sub-of-a-visitor")

        authenticateAnonymously()

        assertRefused(send("POST", "$AUTH_URL/google/link", """{"linkToken": "$linkToken", "password": "$ADMIN_PASSWORD"}"""))

        assertThat(userRepository.findByEmail(User.ADMIN_USERNAME)!!.googleSub).isNull()
    }

    @Test
    fun `should refuse the anonymous registration and record nothing`() {

        authenticateAnonymously()
        visitorEmails.add(VISITOR_EMAIL)

        assertRefused(send("POST", "$AUTH_URL/register", registerBody(VISITOR_EMAIL)))

        assertThat(userCountOf(VISITOR_EMAIL)).isZero()
    }

    @Test
    fun `should refuse the registration of an e-mail that already exists the same way`() {

        authenticateAnonymously()

        assertRefused(send("POST", "$AUTH_URL/register", registerBody(User.ADMIN_USERNAME)))

        assertThat(userCountOf(User.ADMIN_USERNAME)).isEqualTo(1)
    }

    @Test
    fun `should refuse the google login of a new identity and record nothing`() {

        val signIn = googleSignIn("sub-demo-visitor", VISITOR_EMAIL)

        assertThat(signIn.redirect).isEqualTo(OAUTH_FAILED)
        assertThat(signIn.principal).isNull()
        assertThat(userCountOf(VISITOR_EMAIL)).isZero()
        assertThat(userRepository.findByGoogleSub("sub-demo-visitor")).isNull()
    }

    @Test
    fun `should keep the google login of the account that is already linked`() {

        visitorEmails.add(LINKED_EMAIL)
        userService.createGoogleAccount(
            User(
                active = true,
                name = "Linked Visitor",
                email = LINKED_EMAIL,
                password = null,
                defaultLanguage = Language.PT_BR,
                status = UserStatus.APPROVED,
                authProvider = AuthProvider.GOOGLE,
                googleSub = "sub-demo-linked"
            )
        )

        val signIn = googleSignIn("sub-demo-linked", LINKED_EMAIL)

        assertThat(signIn.redirect).isEqualTo("http://client.test/")
        assertThat(signIn.principal!!.email).isEqualTo(LINKED_EMAIL)
    }

    private fun send(method: String, url: String, body: String? = null): ResponseSpec {

        if (method == "DELETE") {
            return restTestClient.delete().uri(url).exchange()
        }

        val request = when (method) {
            "PUT" -> restTestClient.put()
            "PATCH" -> restTestClient.patch()
            else -> restTestClient.post()
        }.uri(url)

        return body
            ?.let { request.contentType(MediaType.APPLICATION_JSON).body(it).exchange() }
            ?: request.exchange()
    }

    private fun assertRefused(response: ResponseSpec) {
        response.expectStatus().isForbidden
            .expectBody()
            .jsonPath("$.error").isEqualTo("demo_mode")
    }

    private fun registerBody(email: String): String =
        """{"name": "Demo Visitor", "email": "$email", "password": "visitor-password"}"""

    private fun userCountOf(email: String): Int = dsl.fetchCount(USERS, USERS.EMAIL.equalIgnoreCase(email))

    private fun googleSignIn(subject: String, email: String): GoogleSignIn {

        visitorEmails.add(email)

        val attributes = mapOf("placeholder" to "value", "sub" to subject, "email" to email, "name" to "Google Visitor", "email_verified" to true)
        val authorities = listOf(SimpleGrantedAuthority("OAUTH2_USER"))
        val authentication = OAuth2AuthenticationToken(DefaultOAuth2User(authorities, attributes, "placeholder"), authorities, "google")

        val session = MockHttpSession()
        val request = MockHttpServletRequest().apply { this.session = session }
        val response = MockHttpServletResponse()

        googleLoginSuccessHandler.onAuthenticationSuccess(request, response, authentication)

        return GoogleSignIn(session, response)
    }

    private class GoogleSignIn(
        private val session: MockHttpSession,
        private val response: MockHttpServletResponse
    ) {

        val redirect: String get() = response.redirectedUrl!!

        val principal: CurrentUser?
            get() = session.takeUnless { it.isInvalid }
                ?.let { (it.getAttribute(SPRING_SECURITY_CONTEXT_KEY) as? SecurityContext)?.authentication?.principal as? CurrentUser }
    }

    companion object {
        private const val VISITOR_EMAIL = "demo-visitor@example.com"
        private const val LINKED_EMAIL = "demo-linked@example.com"
        private const val OAUTH_FAILED = "http://client.test/login?error=oauth_failed"
        private const val AUTH_URL = "/private/v1/auth"
        private const val USERS_URL = "/private/v1/administration/users"
        private const val MAIL_SETTINGS_URL = "/private/v1/administration/mail-settings"
        private const val INSTANCE_SETTINGS_URL = "/private/v1/administration/settings"
    }
}
