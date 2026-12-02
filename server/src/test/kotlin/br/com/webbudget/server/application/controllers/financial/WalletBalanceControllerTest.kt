package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql(
    "/sql/registration/clear-tables.sql",
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-wallet-balances.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class WalletBalanceControllerTest : BaseIntegrationTest() {

    @Test
    fun `should require authentication and the financial role`() {

        authenticateAnonymously()

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isUnauthorized
        restTestClient.get().uri("$ENDPOINT_URL/balances").exchange().expectStatus().isUnauthorized
        restTestClient.get().uri("$ENDPOINT_URL/$MAIN_WALLET").exchange().expectStatus().isUnauthorized

        authenticateWithRoles("REGISTRATION")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isForbidden
        restTestClient.get().uri("$ENDPOINT_URL/balances").exchange().expectStatus().isForbidden
        restTestClient.get().uri("$ENDPOINT_URL/$MAIN_WALLET").exchange().expectStatus().isForbidden
    }

    @Test
    fun `should list the wallets paged with their balances`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?page=0&size=2&sort=name,asc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(2)
            .jsonPath("$.content[0].name").isEqualTo("Financial test inactive wallet")
            .jsonPath("$.content[0].active").isEqualTo(false)
            .jsonPath("$.content[0].currentBalance").isEqualTo(200.0)
            .jsonPath("$.content[0].compartmentsBalance").isEqualTo(500.0)
            .jsonPath("$.content[0].totalBalance").isEqualTo(700.0)
            .jsonPath("$.content[0].compartmentCount").isEqualTo(1)
            .jsonPath("$.content[1].name").isEqualTo("Financial test other wallet")
            .jsonPath("$.page.size").isEqualTo(2)
            .jsonPath("$.page.totalElements").isEqualTo(4)
            .jsonPath("$.page.totalPages").isEqualTo(2)
    }

    @Test
    fun `should sort the list by the free and the total balance and filter by status and text`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?sort=totalBalance,desc&size=1")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].name").isEqualTo("Financial test wallet")
            .jsonPath("$.content[0].totalBalance").isEqualTo(1100.0)

        restTestClient.get()
            .uri("$ENDPOINT_URL?sort=currentBalance,asc&status=ACTIVE")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)
            .jsonPath("$.content[0].name").isEqualTo("Financial test other wallet")

        restTestClient.get()
            .uri("$ENDPOINT_URL?filter=zeroed")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("Financial test zeroed wallet")
    }

    @Test
    fun `should tell the upcoming invoices in the list`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?filter=Financial test wallet")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].upcomingInvoices.total").isEqualTo(345.0)
            .jsonPath("$.content[0].upcomingInvoices.shortfall").isEqualTo(245.0)
            .jsonPath("$.content[0].upcomingInvoices.items.length()").isEqualTo(5)
    }

    @Test
    fun `should list the active wallets and the inactive ones with a balance, with the totals`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/balances")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.wallets.length()").isEqualTo(3)
            .jsonPath("$.wallets[0].name").isEqualTo("Financial test inactive wallet")
            .jsonPath("$.wallets[0].active").isEqualTo(false)
            .jsonPath("$.wallets[0].currentBalance").isEqualTo(200.0)
            .jsonPath("$.wallets[0].compartmentsBalance").isEqualTo(500.0)
            .jsonPath("$.wallets[0].totalBalance").isEqualTo(700.0)
            .jsonPath("$.wallets[0].compartmentCount").isEqualTo(1)
            .jsonPath("$.wallets[1].name").isEqualTo("Financial test other wallet")
            .jsonPath("$.wallets[2].name").isEqualTo("Financial test wallet")
            .jsonPath("$.wallets[2].totalBalance").isEqualTo(1100.0)
            .jsonPath("$.wallets[2].compartmentCount").isEqualTo(1)
            .jsonPath("$.currentBalance").isEqualTo(300.0)
            .jsonPath("$.compartmentsBalance").isEqualTo(1500.0)
            .jsonPath("$.totalBalance").isEqualTo(1800.0)
            .jsonPath("$.shortfallCount").isEqualTo(2)
    }

    @Test
    fun `should leave the zeroed inactive wallet out of the balances`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/balances")
            .exchange()
            .expectStatus().isOk
            .returnResult(String::class.java)
            .responseBody!!

        assertThat(body).doesNotContain("Financial test zeroed wallet")
    }

    @Test
    fun `should tell the shortfall of the invoices in the balances`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/balances")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.wallets[0].upcomingInvoices.total").isEqualTo(30.0)
            .jsonPath("$.wallets[0].upcomingInvoices.shortfall").isEqualTo(0.0)
            .jsonPath("$.wallets[0].upcomingInvoices.items.length()").isEqualTo(1)
            .jsonPath("$.wallets[1].upcomingInvoices.total").isEqualTo(500.0)
            .jsonPath("$.wallets[1].upcomingInvoices.shortfall").isEqualTo(500.0)
            .jsonPath("$.wallets[2].upcomingInvoices.total").isEqualTo(345.0)
            .jsonPath("$.wallets[2].upcomingInvoices.shortfall").isEqualTo(245.0)
            .jsonPath("$.wallets[2].upcomingInvoices.until").isNotEmpty
            .jsonPath("$.wallets[2].upcomingInvoices.items[0].dueDate").isEqualTo("2024-09-10")
            .jsonPath("$.wallets[2].upcomingInvoices.items[0].value").isEqualTo(60.0)
            .jsonPath("$.wallets[2].upcomingInvoices.items[0].status").isEqualTo("CLOSED")
            .jsonPath("$.wallets[2].upcomingInvoices.items[0].card.name").isEqualTo("Balance card overdue")
            .jsonPath("$.wallets[2].upcomingInvoices.items[0].card.lastFourDigits").isEqualTo("9104")
            .jsonPath("$.wallets[2].upcomingInvoices.items[1].dueDate").isEqualTo("2025-01-12")
    }

    @Test
    fun `should find the balance of a wallet by id`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/$MAIN_WALLET")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.id").isEqualTo(MAIN_WALLET)
            .jsonPath("$.name").isEqualTo("Financial test wallet")
            .jsonPath("$.type").isEqualTo("PERSONAL")
            .jsonPath("$.active").isEqualTo(true)
            .jsonPath("$.currentBalance").isEqualTo(100.0)
            .jsonPath("$.compartmentsBalance").isEqualTo(1000.0)
            .jsonPath("$.totalBalance").isEqualTo(1100.0)
            .jsonPath("$.compartmentCount").isEqualTo(1)
            .jsonPath("$.upcomingInvoices.shortfall").isEqualTo(245.0)

        restTestClient.get()
            .uri("$ENDPOINT_URL/$ZEROED_WALLET")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.upcomingInvoices").doesNotExist()
    }

    @Test
    fun `should answer not found when the wallet does not exist`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
            .expectBody()
            .jsonPath("$.error").isEqualTo("resource-not-found")
    }

    @Test
    fun `should let a user with only the financial role handle the balances and the compartments`() {

        authenticateWithRoles("FINANCIAL")

        restTestClient.get().uri("$ENDPOINT_URL/balances").exchange().expectStatus().isOk
        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isOk
        restTestClient.get().uri("$ENDPOINT_URL/$MAIN_WALLET").exchange().expectStatus().isOk
        restTestClient.get().uri("/private/v1/registration/wallets").exchange().expectStatus().isForbidden

        var location = ""

        restTestClient.post()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/compartments")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Savings box", "type": "RESERVE"}""")
            .exchange()
            .expectStatus().isCreated
            .expectHeader().value("Location") { location = it }

        val compartment = location.substringAfterLast("/")

        restTestClient.put()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/compartments/$compartment")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Savings box renamed"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Savings box renamed")

        restTestClient.post()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/compartments/$compartment/movements")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"direction": "DEPOSIT", "value": 40.00}""")
            .exchange()
            .expectStatus().isCreated

        restTestClient.post()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/compartments/$compartment/movements")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"direction": "WITHDRAWAL", "value": 40.00}""")
            .exchange()
            .expectStatus().isCreated

        restTestClient.post()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/reconciliations")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"informedBalance": 1200.00, "shownBalance": 1100.00, "reason": "Interest"}""")
            .exchange()
            .expectStatus().isCreated

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$MAIN_WALLET/compartments/$compartment")
            .exchange()
            .expectStatus().isOk

        restTestClient.get()
            .uri("$ENDPOINT_URL/$MAIN_WALLET")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.currentBalance").isEqualTo(200.0)
            .jsonPath("$.lastReconciliation.difference").isEqualTo(100.0)
    }

    companion object {
        private const val ENDPOINT_URL = "/private/v1/financial/wallets"
        private const val MAIN_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        private const val ZEROED_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a06"
    }
}
