package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.TotpAndGoogleEnabled
import org.apache.catalina.Context
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.tomcat.TomcatWebServer
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext
import org.springframework.core.env.Environment
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.Base64

@TotpAndGoogleEnabled
class OAuthAuthorizationSessionSecurityTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var webServerContext: ServletWebServerApplicationContext

    @Autowired
    private lateinit var environment: Environment

    override fun loginBeforeEach() {
        authenticateAnonymously()
    }

    @Test
    fun `should not create a session for anonymous cookieless requests to the google authorization endpoint`() {

        val manager = ((webServerContext.webServer as TomcatWebServer).tomcat.host.findChildren().first() as Context).manager

        val activeSessionsBefore = manager.activeSessions

        val responses = (1..REQUESTS).map { authorize() }

        val sessionCookies = responses.flatMap { it.headers().allValues("Set-Cookie") }.filter { it.startsWith("JSESSIONID=") }

        assertThat(responses).allMatch { it.statusCode() == 302 }
        assertThat(sessionCookies).isEmpty()
        assertThat(manager.activeSessions - activeSessionsBefore).isZero()
    }

    @Test
    fun `should keep the authorization request in a short lived cookie instead of a session`() {

        val cookie = authorize().headers().allValues("Set-Cookie").first { it.startsWith("$COOKIE_NAME=") }

        assertThat(cookie)
            .contains("HttpOnly")
            .contains("SameSite=Lax")
            .contains("Path=/private")
            .contains("Max-Age=300")
            .doesNotContain("Secure")
    }

    @Test
    fun `should fit the real authorization request in a single cookie`() {

        val cookie = authorize().headers().allValues("Set-Cookie").first { it.startsWith("$COOKIE_NAME=") }

        assertThat(cookie.toByteArray()).hasSizeLessThan(MAX_COOKIE_BYTES)
    }

    @Test
    fun `should answer the callback with the failure redirect when the authorization cookie was tampered with`() {

        val authorization = authorize()

        val bytes = Base64.getUrlDecoder().decode(cookieValue(authorization))
        bytes[bytes.size - 1] = (bytes.last().toInt() xor 1).toByte()
        val tampered = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

        val response = callback("code=a&state=${stateOf(authorization)}", tampered)

        assertThat(response.statusCode()).isEqualTo(302)
        assertThat(response.headers().firstValue("Location").orElseThrow()).isEqualTo(OAUTH_FAILED)
    }

    @Test
    fun `should refuse the callback and keep the cookie when the state is not the one of the authorization`() {

        val authorization = authorize()

        val response = callback("code=a&state=other", cookieValue(authorization))

        assertThat(response.statusCode()).isEqualTo(302)
        assertThat(response.headers().firstValue("Location").orElseThrow()).isEqualTo(OAUTH_FAILED)
        assertThat(response.headers().allValues("Set-Cookie")).noneMatch { it.startsWith("$COOKIE_NAME=") }
    }

    @Test
    fun `should clear the cookie when google answers the callback with an error`() {

        val authorization = authorize()

        val response = callback("error=access_denied&state=${stateOf(authorization)}", cookieValue(authorization))

        assertThat(response.statusCode()).isEqualTo(302)
        assertThat(response.headers().firstValue("Location").orElseThrow()).isEqualTo(OAUTH_FAILED)
        assertThat(response.headers().allValues("Set-Cookie")).anyMatch { it.startsWith("$COOKIE_NAME=;") && it.contains("Max-Age=0") }
    }

    private fun callback(query: String, cookie: String): HttpResponse<Void> =
        HTTP_CLIENT.send(
            HttpRequest.newBuilder(uri("/private/login/oauth2/code/google?$query"))
                .header("Cookie", "$COOKIE_NAME=$cookie")
                .GET()
                .build(),
            HttpResponse.BodyHandlers.discarding()
        )

    private fun cookieValue(response: HttpResponse<Void>): String = response.headers().allValues("Set-Cookie")
        .first { it.startsWith("$COOKIE_NAME=") }
        .substringBefore(";")
        .substringAfter("=")

    private fun stateOf(response: HttpResponse<Void>): String =
        response.headers().firstValue("Location").orElseThrow().substringAfter("state=").substringBefore("&")

    private fun authorize(): HttpResponse<Void> =
        HTTP_CLIENT.send(
            HttpRequest.newBuilder(uri("/private/oauth2/authorization/google")).GET().build(),
            HttpResponse.BodyHandlers.discarding()
        )

    private fun uri(path: String): URI = URI.create("http://localhost:${environment.getRequiredProperty("local.server.port")}$path")

    companion object {
        private const val REQUESTS = 50
        private const val COOKIE_NAME = "oauth2_authorization_request"
        private const val MAX_COOKIE_BYTES = 4096
        private const val OAUTH_FAILED = "http://client.test/login?error=oauth_failed"
        private val HTTP_CLIENT: HttpClient = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build()
    }
}
