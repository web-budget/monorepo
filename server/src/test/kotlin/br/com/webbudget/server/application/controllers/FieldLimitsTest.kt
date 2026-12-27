package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.MethodSource
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient
import java.util.UUID

@Sql("/sql/registration/clear-tables.sql", "/sql/administration/clear-tables.sql")
@Sql("/sql/registration/clear-tables.sql", "/sql/administration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class FieldLimitsTest : BaseIntegrationTest() {

    @ParameterizedTest(name = "{0} {1} {3}")
    @MethodSource("valuesAboveTheLimit")
    fun `should answer unprocessable content naming the field above the limit`(
        method: String,
        path: String,
        body: String,
        field: String,
        code: String
    ) {

        send(HttpMethod.valueOf(method), path, body)
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("field-validation-failed")
            .jsonPath("$.parameters.length()").isEqualTo(1)
            .jsonPath("$.parameters['$field']").isEqualTo(code)
    }

    @Test
    fun `should create a user with the name and the password at the limit`() {

        val password = "é".repeat(36)

        send(
            HttpMethod.POST,
            "/administration/users",
            """{"name": "${"a".repeat(150)}", "email": "limits@webbudget.com.br", "password": "$password",
                "defaultLanguage": "PT_BR", "roles": ["ADMINISTRATION"]}"""
        ).expectStatus().isCreated
    }

    @Test
    fun `should create a financial period with the name and the goals at the limit`() {

        send(
            HttpMethod.POST,
            "/financial/financial-periods",
            """{"name": "${"a".repeat(150)}", "startingAt": "2024-01-01", "endingAt": "2024-01-31",
                "revenuesGoal": $LARGEST_AMOUNT, "expensesGoal": $LARGEST_AMOUNT}"""
        ).expectStatus().isCreated
    }

    @Test
    fun `should create a card with the flag at the limit`() {

        send(
            HttpMethod.POST,
            "/registration/cards",
            """{"name": "Card", "lastFourDigits": "1234", "invoicePaymentDay": 10, "flag": "${"a".repeat(50)}"}"""
        ).expectStatus().isCreated
    }

    private fun send(method: HttpMethod, path: String, body: String): RestTestClient.ResponseSpec =
        restTestClient.method(method)
            .uri("/private/v1$path")
            .contentType(MediaType.APPLICATION_JSON)
            .body(body)
            .exchange()

    companion object {

        private const val LARGEST_AMOUNT = "9999999999999.99"
        private const val TOO_LARGE_AMOUNT = "10000000000000"
        private const val OUT_OF_RANGE = "is-out-of-range"
        private const val TOO_MANY_BYTES = "has-max-bytes-of-72"

        @JvmStatic
        fun valuesAboveTheLimit(): List<Arguments> = textsAboveTheLimit() + passwordsAboveTheLimit() + amountsAboveTheLimit()

        private fun textsAboveTheLimit(): List<Arguments> {

            val id = UUID.randomUUID()
            val name = "a".repeat(151)
            val email = "${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.com"
            val flag = "a".repeat(51)

            val user = """"defaultLanguage": "PT_BR", "roles": ["ADMINISTRATION"]"""
            val period = """"startingAt": "2024-01-01", "endingAt": "2024-01-31""""
            val card = """"name": "Card", "lastFourDigits": "1234", "invoicePaymentDay": 10, "flag": "$flag""""

            return listOf(
                above("POST", "/administration/users",
                    """{"name": "$name", "email": "a@b.com", "password": "secret", $user}""", "name", "has-max-chars-of-150"),
                above("POST", "/administration/users",
                    """{"name": "Name", "email": "$email", "password": "secret", $user}""", "email", "has-max-chars-of-254"),
                above("PUT", "/administration/users/$id",
                    """{"active": true, "name": "$name", $user}""", "name", "has-max-chars-of-150"),
                above("POST", "/financial/financial-periods", """{"name": "$name", $period}""", "name", "has-max-chars-of-150"),
                above("PUT", "/financial/financial-periods/$id", """{"name": "$name"}""", "name", "has-max-chars-of-150"),
                above("POST", "/registration/cards", """{$card}""", "flag", "has-max-chars-of-50"),
                above("PUT", "/registration/cards/$id", """{$card, "active": true}""", "flag", "has-max-chars-of-50")
            )
        }

        private fun passwordsAboveTheLimit(): List<Arguments> {

            val id = UUID.randomUUID()
            val password = "é".repeat(37)

            return listOf(
                above("POST", "/administration/users",
                    """{"name": "Name", "email": "a@b.com", "password": "$password", "defaultLanguage": "PT_BR",
                        "roles": ["ADMINISTRATION"]}""", "password", TOO_MANY_BYTES),
                above("PATCH", "/administration/users/$id/update-password",
                    """{"temporary": false, "password": "$password"}""", "password", TOO_MANY_BYTES),
                above("PATCH", "/accounts/recover-password",
                    """{"token": "$id", "email": "a@b.com", "password": "$password"}""", "password", TOO_MANY_BYTES)
            )
        }

        private fun amountsAboveTheLimit(): List<Arguments> {

            val id = UUID.randomUUID()
            val amount = TOO_LARGE_AMOUNT

            val movement = """"name": "Name", "financialPeriod": "$id", "classification": "$id", "costCenter": "$id""""
            val purchase = """"name": "Name", "classification": "$id", "costCenter": "$id""""
            val period = """"name": "Name", "startingAt": "2024-01-01", "endingAt": "2024-01-31""""
            val recurring = """"name": "Name", "autoLaunch": false, "classification": "$id", "costCenter": "$id""""

            return listOf(
                amount("POST", "/financial/movements",
                    """{$movement, "type": "EXPENSE", "value": $amount}""", "value"),
                amount("POST", "/financial/movements",
                    """{$movement, "type": "EXPENSE", "value": 1, "payment": {"value": $amount}}""", "payment.value"),
                amount("POST", "/financial/movements",
                    """{$movement, "type": "EXPENSE", "value": 1, "payment": {"discount": $amount}}""", "payment.discount"),
                amount("PUT", "/financial/movements/$id", """{$movement, "value": $amount}""", "value"),
                amount("PATCH", "/financial/movements/$id/value", """{"value": $amount}""", "value"),
                amount("PATCH", "/financial/movements/$id/pay", """{"value": $amount}""", "value"),
                amount("PATCH", "/financial/movements/$id/pay", """{"discount": $amount}""", "discount"),
                amount("PATCH", "/financial/movements/pay",
                    """{"movements": [{"id": "$id", "value": $amount}]}""", "movements[0].value"),
                amount("PATCH", "/financial/movements/pay",
                    """{"movements": [{"id": "$id", "discount": $amount}]}""", "movements[0].discount"),
                amount("POST", "/financial/card-purchases",
                    """{$purchase, "card": "$id", "financialPeriod": "$id", "value": $amount}""", "value"),
                amount("PUT", "/financial/card-purchases/$id", """{$purchase, "value": $amount}""", "value"),
                amount("POST", "/financial/transfers",
                    """{"fromWallet": "$id", "toWallet": "$id", "value": $amount}""", "value"),
                amount("POST", "/financial/wallets/$id/compartments",
                    """{"name": "Name", "type": "GOAL", "targetValue": $amount}""", "targetValue"),
                amount("PUT", "/financial/wallets/$id/compartments/$id",
                    """{"name": "Name", "targetValue": $amount}""", "targetValue"),
                amount("POST", "/financial/wallets/$id/compartments/$id/movements",
                    """{"direction": "DEPOSIT", "value": $amount}""", "value"),
                amount("PUT", "/financial/imports/$id/reimbursement",
                    """{"name": "Name", "costCenter": "$id", "classification": "$id", "value": $amount}""", "value"),
                amount("POST", "/financial/recurring-movements",
                    """{$recurring, "type": "EXPENSE", "valueKind": "FIXED", "value": $amount}""", "value"),
                amount("PATCH", "/financial/recurring-movements/$id/value", """{"value": $amount}""", "value"),
                amount("POST", "/financial/recurring-movements/launch",
                    """{"financialPeriod": "$id", "recurringMovements": [{"id": "$id", "value": $amount}]}""",
                    "recurringMovements[0].value"),
                amount("POST", "/financial/recurring-movements/$id/launch-extra",
                    """{"financialPeriod": "$id", "quantity": 1, "value": $amount}""", "value"),
                amount("POST", "/registration/cost-centers",
                    """{"name": "Name", "incomeBudget": $amount}""", "incomeBudget"),
                amount("POST", "/registration/cost-centers",
                    """{"name": "Name", "expenseBudget": $amount}""", "expenseBudget"),
                amount("PUT", "/registration/cost-centers/$id",
                    """{"name": "Name", "active": true, "incomeBudget": $amount}""", "incomeBudget"),
                amount("PUT", "/registration/cost-centers/$id",
                    """{"name": "Name", "active": true, "expenseBudget": $amount}""", "expenseBudget"),
                amount("POST", "/financial/financial-periods", """{$period, "revenuesGoal": $amount}""", "revenuesGoal"),
                amount("POST", "/financial/financial-periods", """{$period, "expensesGoal": $amount}""", "expensesGoal"),
                amount("PUT", "/financial/financial-periods/$id",
                    """{"name": "Name", "revenuesGoal": $amount}""", "revenuesGoal"),
                amount("PUT", "/financial/financial-periods/$id",
                    """{"name": "Name", "expensesGoal": $amount}""", "expensesGoal")
            )
        }

        private fun amount(method: String, path: String, body: String, field: String): Arguments =
            above(method, path, body, field, OUT_OF_RANGE)

        private fun above(method: String, path: String, body: String, field: String, code: String): Arguments =
            Arguments.of(method, path, body, field, code)
    }
}
