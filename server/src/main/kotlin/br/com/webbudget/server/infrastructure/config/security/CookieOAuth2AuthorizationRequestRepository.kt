package br.com.webbudget.server.infrastructure.config.security

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseCookie
import org.springframework.security.jackson.SecurityJacksonModules
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.stereotype.Component
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

@Component
class CookieOAuth2AuthorizationRequestRepository(
    private val clock: Clock
) : AuthorizationRequestRepository<OAuth2AuthorizationRequest> {

    private val secureRandom = SecureRandom()

    private val key = SecretKeySpec(ByteArray(KEY_LENGTH).also(secureRandom::nextBytes), "AES")

    private val jsonMapper = JsonMapper.builder()
        .addModules(SecurityJacksonModules.getModules(CookieOAuth2AuthorizationRequestRepository::class.java.classLoader))
        .build()

    override fun loadAuthorizationRequest(request: HttpServletRequest): OAuth2AuthorizationRequest? {

        val value = request.cookies?.firstOrNull { it.name == COOKIE_NAME }?.value

        if (value.isNullOrEmpty()) {
            return null
        }

        val authorizationRequest = try {
            decode(value)
        } catch (_: GeneralSecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        } catch (_: JacksonException) {
            null
        }

        val state = request.getParameter(STATE_PARAMETER) ?: return null

        return authorizationRequest?.takeIf { it.state == state }
    }

    override fun saveAuthorizationRequest(
        authorizationRequest: OAuth2AuthorizationRequest,
        request: HttpServletRequest,
        response: HttpServletResponse
    ) {

        val cookie = cookieBuilder(encode(authorizationRequest), request)
            .maxAge(VALIDITY)
            .build()

        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString())
    }

    override fun removeAuthorizationRequest(
        request: HttpServletRequest,
        response: HttpServletResponse
    ): OAuth2AuthorizationRequest? {

        val authorizationRequest = loadAuthorizationRequest(request)

        if (authorizationRequest != null) {
            clearCookie(request, response)
        }

        return authorizationRequest
    }

    private fun clearCookie(request: HttpServletRequest, response: HttpServletResponse) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookieBuilder("", request).maxAge(Duration.ZERO).build().toString())
    }

    private fun cookieBuilder(value: String, request: HttpServletRequest): ResponseCookie.ResponseCookieBuilder =
        ResponseCookie.from(COOKIE_NAME, value)
            .httpOnly(true)
            .secure(request.isSecure)
            .sameSite(SAME_SITE_LAX)
            .path(COOKIE_PATH)

    private fun encode(authorizationRequest: OAuth2AuthorizationRequest): String {

        val expiresAt = clock.instant().plus(VALIDITY).epochSecond

        val plain = ByteBuffer.allocate(Long.SIZE_BYTES).putLong(expiresAt).array() +
            jsonMapper.writeValueAsBytes(authorizationRequest)

        val initializationVector = ByteArray(INITIALIZATION_VECTOR_LENGTH).also(secureRandom::nextBytes)

        val cipher = Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_LENGTH_BITS, initializationVector))
        }

        return Base64.getUrlEncoder().withoutPadding().encodeToString(initializationVector + cipher.doFinal(plain))
    }

    private fun decode(value: String): OAuth2AuthorizationRequest? {

        val bytes = Base64.getUrlDecoder().decode(value)

        val cipher = Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_LENGTH_BITS, bytes, 0, INITIALIZATION_VECTOR_LENGTH))
        }

        val plain = cipher.doFinal(bytes, INITIALIZATION_VECTOR_LENGTH, bytes.size - INITIALIZATION_VECTOR_LENGTH)

        val expiresAt = ByteBuffer.wrap(plain, 0, Long.SIZE_BYTES).long

        if (clock.instant().epochSecond > expiresAt) {
            return null
        }

        return jsonMapper.readValue(
            plain.copyOfRange(Long.SIZE_BYTES, plain.size),
            OAuth2AuthorizationRequest::class.java
        )
    }

    companion object {

        const val COOKIE_NAME = "oauth2_authorization_request"

        private const val STATE_PARAMETER = "state"
        private const val COOKIE_PATH = "/private"
        private const val SAME_SITE_LAX = "Lax"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val KEY_LENGTH = 32
        private const val INITIALIZATION_VECTOR_LENGTH = 12
        private const val TAG_LENGTH_BITS = 128

        private val VALIDITY = Duration.ofMinutes(5)
    }
}
