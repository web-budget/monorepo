package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.test.context.jdbc.Sql
import java.util.UUID

@Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-wallets.sql", "/sql/registration/create-cards.sql")
class CardLookupControllerTest : BaseIntegrationTest() {

    @Test
    fun `should require authentication and the financial role`() {

        authenticateAnonymously()

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isUnauthorized
        restTestClient.get().uri("$ENDPOINT_URL/$CARD_ID").exchange().expectStatus().isUnauthorized

        authenticateWithRoles("REGISTRATION")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isForbidden
        restTestClient.get().uri("$ENDPOINT_URL/$CARD_ID").exchange().expectStatus().isForbidden
    }

    @Test
    fun `should answer to a user with only the financial role and keep the registration endpoint closed to it`() {

        authenticateWithRoles("FINANCIAL")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isOk
        restTestClient.get().uri("$ENDPOINT_URL/$CARD_ID").exchange().expectStatus().isOk
        restTestClient.get().uri(REGISTRATION_URL).exchange().expectStatus().isForbidden
    }

    @Test
    fun `should return the same as the registration endpoint for paging, sorting and filters`() {

        listOf(
            "?page=0&size=1&sort=lastFourDigits,asc",
            "?page=1&size=1&sort=invoicePaymentDay,desc",
            "?filter=itau",
            "?filter=BANK ACC",
            "?status=ACTIVE",
            "?status=INACTIVE",
            "?status=ALL&sort=name,asc"
        ).forEach { query ->
            assertThat(fetch(ENDPOINT_URL + query)).isEqualTo(fetch(REGISTRATION_URL + query))
        }

        assertThat(fetch("$ENDPOINT_URL/$CARD_ID")).isEqualTo(fetch("$REGISTRATION_URL/$CARD_ID"))
    }

    @Test
    fun `should list the cards paged, sorted and filtered`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?page=0&size=1&sort=lastFourDigits,asc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("XP Infinite")
            .jsonPath("$.page.totalElements").isEqualTo(2)
            .jsonPath("$.page.totalPages").isEqualTo(2)

        restTestClient.get()
            .uri("$ENDPOINT_URL?filter=ITAU")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("Itau Personalite")

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=INACTIVE")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("XP Infinite")

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=ALL")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)
    }

    @Test
    fun `should find a card with its wallet`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/$CARD_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.id").isEqualTo(CARD_ID)
            .jsonPath("$.lastFourDigits").isEqualTo("5431")
            .jsonPath("$.wallet.id").isEqualTo(WALLET_ID)
            .jsonPath("$.wallet.name").isEqualTo("Bank account")
    }

    @Test
    fun `should answer not found when the card does not exist`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should not accept writes`() {

        restTestClient.post().uri(ENDPOINT_URL).exchange().expectStatus().isEqualTo(405)
        restTestClient.put().uri("$ENDPOINT_URL/$CARD_ID").exchange().expectStatus().isEqualTo(405)
        restTestClient.delete().uri("$ENDPOINT_URL/$CARD_ID").exchange().expectStatus().isEqualTo(405)
    }

    private fun fetch(uri: String): String = restTestClient.get()
        .uri(uri)
        .exchange()
        .expectStatus().isOk
        .returnResult(String::class.java)
        .responseBody!!

    companion object {
        private const val ENDPOINT_URL = "/private/v1/financial/cards"
        private const val REGISTRATION_URL = "/private/v1/registration/cards"
        private const val CARD_ID = "07a25a3d-ac5c-46b0-9174-24f69b2dc36c"
        private const val WALLET_ID = "cd00845c-ae27-47e4-8282-c8df1c42acfe"
    }
}
