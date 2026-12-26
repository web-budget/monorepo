package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class PeriodFlowResponseTest : BaseIntegrationTest() {

    @Test
    fun `should answer and record the whole result of a period with movements`() {

        createMovement("Salary", "INCOME", "1000.55", INCOME)
        createMovement("Rent", "EXPENSE", "400.10", EXPENSE)

        assertThat(result()).isEqualTo(
            """{"revenues":1000.55,"expenses":400.10,"result":600.45,"recorded":false,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
        assertThat(close()).isEqualTo(
            """{"revenues":1000.55,"expenses":400.10,"result":600.45,"recorded":true,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
        assertThat(result()).isEqualTo(
            """{"revenues":1000.55,"expenses":400.10,"result":600.45,"recorded":true,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
    }

    @Test
    fun `should answer and record the whole result of a period with only one side`() {

        createMovement("Salary", "INCOME", "10.00", INCOME)

        assertThat(result()).isEqualTo(
            """{"revenues":10.00,"expenses":0,"result":10.00,"recorded":false,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
        assertThat(close()).isEqualTo(
            """{"revenues":10.00,"expenses":0,"result":10.00,"recorded":true,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
    }

    @Test
    fun `should answer and record the whole result of an empty period`() {

        assertThat(result()).isEqualTo(
            """{"revenues":0,"expenses":0,"result":0,"recorded":false,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
        assertThat(close()).isEqualTo(
            """{"revenues":0,"expenses":0,"result":0,"recorded":true,"toPay":0,"overdueExpenses":0,"paidOnCard":0}"""
        )
    }

    private fun result(): String = restTestClient.get()
        .uri("$PERIODS/$AUGUST/result")
        .exchange()
        .expectStatus().isOk
        .expectBody(String::class.java)
        .returnResult()
        .responseBody!!

    private fun close(): String = restTestClient.patch()
        .uri("$PERIODS/$AUGUST/close")
        .exchange()
        .expectStatus().isOk
        .expectBody(String::class.java)
        .returnResult()
        .responseBody!!

    private fun createMovement(name: String, type: String, value: String, classification: String) {
        restTestClient.post()
            .uri("/private/v1/financial/movements")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """
                {"name": "$name", "type": "$type", "value": $value, "financialPeriod": "$AUGUST",
                 "classification": "$classification", "costCenter": "$COST_CENTER", "payment": {"wallet": "$WALLET"}}
                """.trimIndent()
            )
            .exchange()
            .expectStatus().isCreated
    }

    companion object {
        private const val PERIODS = "/private/v1/financial/financial-periods"
        private const val AUGUST = "6248abb7-a8ad-4d2b-a0a4-0417b98cb008"
        private const val EXPENSE = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        private const val INCOME = "fd17c780-50b0-4669-9c1c-272c6f5d3413"
        private const val COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        private const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
    }
}
