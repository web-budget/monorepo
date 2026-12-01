package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.test.context.jdbc.Sql

@Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-cost-centers.sql")
class CostCenterLookupControllerTest : BaseIntegrationTest() {

    @Test
    fun `should require authentication and the financial role`() {

        authenticateAnonymously()

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isUnauthorized

        authenticateWithRoles("REGISTRATION")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isForbidden
    }

    @Test
    fun `should answer to a user with only the financial role and keep the registration endpoint closed to it`() {

        authenticateWithRoles("FINANCIAL")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isOk
        restTestClient.get().uri(REGISTRATION_URL).exchange().expectStatus().isForbidden
    }

    @Test
    fun `should return the same as the registration endpoint for paging, sorting and filters`() {

        listOf(
            "?page=0&size=2&sort=fullName,desc",
            "?filter=carro",
            "?filter=do carro",
            "?status=ACTIVE",
            "?status=INACTIVE",
            "?status=ALL&sort=name,asc"
        ).forEach { query ->
            assertThat(fetch(ENDPOINT_URL + query)).isEqualTo(fetch(REGISTRATION_URL + query))
        }
    }

    @Test
    fun `should list the cost centers paged, sorted and filtered`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?page=0&size=2&sort=fullName,desc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(2)
            .jsonPath("$.content[0].fullName").isEqualTo("Outros")
            .jsonPath("$.content[1].fullName").isEqualTo("Carro > Impostos")
            .jsonPath("$.page.totalElements").isEqualTo(3)
            .jsonPath("$.page.totalPages").isEqualTo(2)

        restTestClient.get()
            .uri("$ENDPOINT_URL?filter=CARRO")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=INACTIVE")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("Impostos")

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=ALL")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(3)
    }

    @Test
    fun `should not accept writes`() {

        restTestClient.post().uri(ENDPOINT_URL).exchange().expectStatus().isEqualTo(405)
        restTestClient.put().uri("$ENDPOINT_URL/$OTHERS_ID").exchange().expectStatus().isEqualTo(404)
        restTestClient.delete().uri("$ENDPOINT_URL/$OTHERS_ID").exchange().expectStatus().isEqualTo(404)
    }

    private fun fetch(uri: String): String = restTestClient.get()
        .uri(uri)
        .exchange()
        .expectStatus().isOk
        .returnResult(String::class.java)
        .responseBody!!

    companion object {
        private const val ENDPOINT_URL = "/private/v1/financial/cost-centers"
        private const val REGISTRATION_URL = "/private/v1/registration/cost-centers"
        private const val OTHERS_ID = "52e3456b-1b0d-42c5-8be0-07ddaecce441"
    }
}
