package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.utilities.MutableClock
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import java.time.Duration
import java.util.Base64

class CookieOAuth2AuthorizationRequestRepositoryTest {

    private val clock = MutableClock()

    private val repository = CookieOAuth2AuthorizationRequestRepository(clock)

    @Test
    fun `should give back the saved authorization request from the cookie`() {

        val authorizationRequest = authorizationRequest()
        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest, MockHttpServletRequest(), response)

        val loaded = repository.loadAuthorizationRequest(requestCarrying(response))

        assertThat(loaded).isNotNull
        assertThat(loaded!!.state).isEqualTo(authorizationRequest.state)
        assertThat(loaded.clientId).isEqualTo(authorizationRequest.clientId)
        assertThat(loaded.redirectUri).isEqualTo(authorizationRequest.redirectUri)
        assertThat(loaded.scopes).isEqualTo(authorizationRequest.scopes)
        assertThat(loaded.authorizationRequestUri).isEqualTo(authorizationRequest.authorizationRequestUri)
        assertThat(loaded.attributes).isEqualTo(authorizationRequest.attributes)
        assertThat(loaded.additionalParameters).isEqualTo(authorizationRequest.additionalParameters)
    }

    @Test
    fun `should not write the authorization request in the clear`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        assertThat(response.getCookie(COOKIE_NAME)!!.value).doesNotContain("test-client-id").doesNotContain("state-value")
    }

    @Test
    fun `should mark the cookie secure only when the request is secure`() {

        val insecure = MockHttpServletResponse()
        val secure = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), insecure)
        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest().apply { isSecure = true }, secure)

        assertThat(insecure.getCookie(COOKIE_NAME)!!.secure).isFalse()
        assertThat(secure.getCookie(COOKIE_NAME)!!.secure).isTrue()
    }

    @Test
    fun `should limit the cookie to the private path for five minutes`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        val cookie = response.getCookie(COOKIE_NAME)!!

        assertThat(cookie.isHttpOnly).isTrue()
        assertThat(cookie.path).isEqualTo("/private")
        assertThat(cookie.maxAge).isEqualTo(300)
        assertThat(response.getHeaders("Set-Cookie").first()).contains("SameSite=Lax")
    }

    @Test
    fun `should refuse a cookie that was tampered with`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        val value = response.getCookie(COOKIE_NAME)!!.value
        val bytes = Base64.getUrlDecoder().decode(value)
        bytes[bytes.size - 1] = (bytes.last().toInt() xor 1).toByte()
        val tampered = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

        assertThat(repository.loadAuthorizationRequest(requestCarrying(tampered))).isNull()
    }

    @Test
    fun `should refuse a cookie that is not valid`() {

        assertThat(repository.loadAuthorizationRequest(requestCarrying("not-a-cookie"))).isNull()
        assertThat(repository.loadAuthorizationRequest(requestCarrying(""))).isNull()
        assertThat(repository.loadAuthorizationRequest(MockHttpServletRequest())).isNull()
    }

    @Test
    fun `should refuse a cookie written by another instance`() {

        val response = MockHttpServletResponse()

        CookieOAuth2AuthorizationRequestRepository(clock)
            .saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        assertThat(repository.loadAuthorizationRequest(requestCarrying(response))).isNull()
    }

    @Test
    fun `should refuse an expired cookie even when the browser still sends it`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        clock.advance(Duration.ofMinutes(5).plusSeconds(1))

        assertThat(repository.loadAuthorizationRequest(requestCarrying(response))).isNull()
    }

    @Test
    fun `should accept the cookie until the last second of its validity`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        clock.advance(Duration.ofMinutes(5).minusSeconds(1))

        assertThat(repository.loadAuthorizationRequest(requestCarrying(response))).isNotNull
    }

    @Test
    fun `should refuse the cookie when the state of the callback differs`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        val value = response.getCookie(COOKIE_NAME)!!.value

        assertThat(repository.loadAuthorizationRequest(requestCarrying(value, "other-state"))).isNull()
        assertThat(repository.loadAuthorizationRequest(MockHttpServletRequest().apply { setCookies(Cookie(COOKIE_NAME, value)) })).isNull()
    }

    @Test
    fun `should keep the cookie when a callback with another state tries to remove it`() {

        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), response)

        val removal = MockHttpServletResponse()

        val removed = repository.removeAuthorizationRequest(requestCarrying(response.getCookie(COOKIE_NAME)!!.value, "other-state"), removal)

        assertThat(removed).isNull()
        assertThat(removal.getCookie(COOKIE_NAME)).isNull()
    }

    @Test
    fun `should fit a realistic google authorization request in a single cookie`() {

        val realistic = OAuth2AuthorizationRequest.authorizationCode()
            .authorizationUri("https://accounts.google.com/o/oauth2/v2/auth")
            .clientId("1234567890-abcdefghijklmnopqrstuvwxyz0123456789ab.apps.googleusercontent.com")
            .redirectUri("https://budget.example.com/private/login/oauth2/code/google")
            .scopes(setOf("openid", "profile", "email"))
            .state("a".repeat(43))
            .attributes { it["registration_id"] = "google" }
            .additionalParameters(mapOf("nonce" to "b".repeat(43)))
            .build()
        val response = MockHttpServletResponse()

        repository.saveAuthorizationRequest(realistic, MockHttpServletRequest(), response)

        assertThat(response.getHeader("Set-Cookie")!!.toByteArray()).hasSizeLessThan(4096)
    }

    @Test
    fun `should return the authorization request and clear the cookie when removing it`() {

        val saved = MockHttpServletResponse()

        repository.saveAuthorizationRequest(authorizationRequest(), MockHttpServletRequest(), saved)

        val removal = MockHttpServletResponse()

        val removed = repository.removeAuthorizationRequest(requestCarrying(saved), removal)

        assertThat(removed).isNotNull
        assertThat(removed!!.state).isEqualTo("state-value")

        val cleared = removal.getCookie(COOKIE_NAME)!!

        assertThat(cleared.maxAge).isZero()
        assertThat(cleared.path).isEqualTo("/private")
        assertThat(cleared.value).isEmpty()
    }

    private fun requestCarrying(response: MockHttpServletResponse): MockHttpServletRequest =
        requestCarrying(response.getCookie(COOKIE_NAME)!!.value)

    private fun requestCarrying(value: String, state: String = "state-value"): MockHttpServletRequest =
        MockHttpServletRequest().apply {
            setCookies(Cookie(COOKIE_NAME, value))
            setParameter("state", state)
        }

    private fun authorizationRequest(): OAuth2AuthorizationRequest = OAuth2AuthorizationRequest.authorizationCode()
        .authorizationUri("https://accounts.google.com/o/oauth2/v2/auth")
        .clientId("test-client-id")
        .redirectUri("http://localhost:8085/private/login/oauth2/code/google")
        .scopes(setOf("openid", "profile", "email"))
        .state("state-value")
        .attributes { it["registration_id"] = "google" }
        .additionalParameters(mapOf("nonce" to "nonce-value"))
        .build()

    companion object {
        private const val COOKIE_NAME = "oauth2_authorization_request"
    }
}
