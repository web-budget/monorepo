package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import org.junit.jupiter.api.Test
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-statement-compartment-entries.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class WalletEntryCompartmentSummaryTest : BaseIntegrationTest() {

    @Test
    fun `should keep deposits and withdrawals of compartments out of the totals but in the statement`() {

        restTestClient.get()
            .uri(STATEMENT_URL)
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(4)
            .jsonPath("$.content[0].origin").isEqualTo("COMPARTMENT")
            .jsonPath("$.content[1].origin").isEqualTo("COMPARTMENT")
            .jsonPath("$.content[2].origin").isEqualTo("EXPENSE")
            .jsonPath("$.content[3].origin").isEqualTo("INCOME")

        restTestClient.get()
            .uri("$STATEMENT_URL/summary")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.credits.total").isEqualTo(1000.0)
            .jsonPath("$.credits.count").isEqualTo(1)
            .jsonPath("$.debits.total").isEqualTo(400.0)
            .jsonPath("$.debits.count").isEqualTo(1)
            .jsonPath("$.lastEntryOn").isEqualTo("2024-12-04T09:00:00")
    }

    @Test
    fun `should zero the totals when the origin filter is only the compartment`() {

        restTestClient.get()
            .uri("$STATEMENT_URL?origins=COMPARTMENT")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)

        restTestClient.get()
            .uri("$STATEMENT_URL/summary?origins=COMPARTMENT")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.credits.total").isEqualTo(0)
            .jsonPath("$.credits.count").isEqualTo(0)
            .jsonPath("$.debits.total").isEqualTo(0)
            .jsonPath("$.debits.count").isEqualTo(0)
            .jsonPath("$.lastEntryOn").isEqualTo("2024-12-04T09:00:00")
    }

    companion object {
        private const val STATEMENT_URL = "/private/v1/financial/wallets/7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01/statement"
    }
}
