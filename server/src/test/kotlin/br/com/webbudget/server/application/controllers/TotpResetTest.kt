package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.domain.entities.administration.User
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

class TotpResetTest : BaseTotpTest() {

    @Test
    fun `should reset the totp of a user and drop the trusted devices in one go`() {

        val secret = createTotpUser(EMAIL)
        authenticateAnonymously()

        val token = cookieToken(trustDevice(EMAIL, secret))
        val user = userRepository.findByEmail(EMAIL)!!

        authenticateAs(User.ADMIN_USERNAME, ADMIN_PASSWORD, adminSecret)

        resetTotp(user.externalId!!).expectStatus().isOk

        assertThat(totpEnabled(user)).isFalse()
        assertThat(storedSecret(user)).isNull()
        assertThat(trustedDeviceCount()).isZero()

        authenticateAnonymously()

        postLogin(EMAIL, PASSWORD, deviceToken = token)
            .expectStatus().isAccepted
            .expectBody()
            .jsonPath("$.status").isEqualTo("needs_enrollment")
    }

    @Test
    fun `should not touch the devices of other users when resetting the totp`() {

        val secret = createTotpUser(EMAIL)
        val otherSecret = createTotpUser(OTHER_EMAIL)
        authenticateAnonymously()

        trustDevice(EMAIL, secret)
        trustDevice(OTHER_EMAIL, otherSecret)

        authenticateAs(User.ADMIN_USERNAME, ADMIN_PASSWORD, adminSecret)

        resetTotp(userRepository.findByEmail(EMAIL)!!.externalId!!).expectStatus().isOk

        assertThat(trustedDeviceCount()).isEqualTo(1)
        assertThat(totpEnabled(userRepository.findByEmail(OTHER_EMAIL)!!)).isTrue()
    }

    @Test
    fun `should only let the administration reset a totp and never on the own account`() {

        val user = createTotpUser(EMAIL).let { userRepository.findByEmail(EMAIL)!! }

        resetTotp(userRepository.findByEmail(User.ADMIN_USERNAME)!!.externalId!!)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("self-action-not-allowed")

        resetTotp(UUID.randomUUID()).expectStatus().isNotFound

        authenticateAs(EMAIL, PASSWORD, storedSecret(user)!!)
        createTotpUser(OTHER_EMAIL)

        resetTotp(userRepository.findByEmail(OTHER_EMAIL)!!.externalId!!).expectStatus().isForbidden

        assertThat(totpEnabled(userRepository.findByEmail(OTHER_EMAIL)!!)).isTrue()
    }

    @Test
    fun `should show whether the totp is enabled on the user view and never the secret`() {

        val user = createTotpUser(EMAIL).let { userRepository.findByEmail(EMAIL)!! }
        createLoginUser(OTHER_EMAIL, PASSWORD)

        restTestClient.get().uri("/private/v1/administration/users/${user.externalId}").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.totpEnabled").isEqualTo(true)
            .jsonPath("$.totpSecret").doesNotExist()
            .jsonPath("$.totp_secret").doesNotExist()
            .jsonPath("$.secret").doesNotExist()

        restTestClient.get().uri("/private/v1/administration/users/${userRepository.findByEmail(OTHER_EMAIL)!!.externalId}").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.totpEnabled").isEqualTo(false)
    }
}
