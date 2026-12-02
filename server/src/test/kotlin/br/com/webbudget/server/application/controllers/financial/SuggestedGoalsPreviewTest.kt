package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient.BodyContentSpec
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Sql("/sql/registration/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class SuggestedGoalsPreviewTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should suggest the median of the last six periods leaving the oldest one out`() {

        (1..7).forEach { month ->
            insertPeriod(month, expenses = month * 10, revenues = month * 100)
        }

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(450.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(45.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(6)
    }

    @Test
    fun `should use the middle value when the quantity of periods is odd`() {

        (1..5).forEach { month ->
            insertPeriod(month, expenses = month * 10, revenues = month * 100)
        }

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(300.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(30.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(5)
    }

    @Test
    fun `should average the two periods when there are only two`() {

        insertPeriod(1, expenses = "10.02", revenues = "100.00")
        insertPeriod(2, expenses = "10.03", revenues = "200.00")

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(150.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(10.03)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(2)
    }

    @Test
    fun `should suggest the value itself when there is only one period`() {

        insertPeriod(1, expenses = "123.45", revenues = "999.99")

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(999.99)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(123.45)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(1)
    }

    @Test
    fun `should leave the periods without realized movement out of the window`() {

        (1..5).forEach { month ->
            insertPeriod(month, expenses = month * 10, revenues = month * 100)
        }
        insertPeriod(7, expenses = 0, revenues = 0)
        insertPeriod(8, expenses = 0, revenues = 0, recorded = false)

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(300.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(30.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(5)
    }

    @Test
    fun `should count an open period by what was paid by wallet`() {

        insertPeriod(1, expenses = 30, revenues = 100)
        createMovement("Salary", "INCOME", "300.00")
        createMovement("Rent", "EXPENSE", "70.00")
        createMovement("Open bill", "EXPENSE", "900.00", paid = false)

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(200.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(50.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(2)
    }

    @Test
    fun `should count a period with only one of the sides realized`() {

        insertPeriod(1, expenses = 0, revenues = 500)
        insertPeriod(2, expenses = 80, revenues = 0)

        suggestedGoals()
            .jsonPath("$.suggestedGoals.revenues").isEqualTo(250.0)
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(40.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(2)
    }

    @Test
    fun `should break a tie on the ending date by the period id`() {

        (1..7).forEach { month ->
            insertPeriod(month, expenses = month * 10, revenues = month * 100, endingAt = "2024-12-31")
        }

        suggestedGoals()
            .jsonPath("$.suggestedGoals.expenses").isEqualTo(45.0)
            .jsonPath("$.suggestedGoals.periods").isEqualTo(6)
    }

    @Test
    fun `should send null goals and zero periods when there is no history`() {

        suggestedGoals()
            .jsonPath("$.suggestedGoals").value(Map::class.java) { goals ->
                assertThat(goals.keys).contains("revenues", "expenses")
                assertThat(goals["revenues"]).isNull()
                assertThat(goals["expenses"]).isNull()
            }
            .jsonPath("$.suggestedGoals.periods").isEqualTo(0)
    }

    private fun createMovement(name: String, type: String, value: String, paid: Boolean = true) {

        val payment = if (paid) """, "payment": {"wallet": "$WALLET"}""" else ""
        val classification = if (type == "INCOME") INCOME else EXPENSE

        restTestClient.post()
            .uri("/private/v1/financial/movements")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """
                {"name": "$name", "type": "$type", "value": $value, "financialPeriod": "$OPEN_PERIOD",
                 "classification": "$classification", "costCenter": "$COST_CENTER"$payment}
                """.trimIndent()
            )
            .exchange()
            .expectStatus().isCreated
    }

    private fun suggestedGoals(): BodyContentSpec = restTestClient.get().uri(ENDPOINT_URL).exchange()
        .expectStatus().isOk
        .expectBody()

    private fun insertPeriod(
        month: Int,
        expenses: Any,
        revenues: Any,
        recorded: Boolean = true,
        endingAt: String = "2024-%02d-28".format(month)
    ) {

        val id = 9200L + month

        dsl.insertInto(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.ID, id)
            .set(FINANCIAL_PERIODS.EXTERNAL_ID, UUID.randomUUID())
            .set(FINANCIAL_PERIODS.VERSION, 0.toShort())
            .set(FINANCIAL_PERIODS.CREATED_ON, LocalDateTime.now())
            .set(FINANCIAL_PERIODS.NAME, "Suggested goals test $month")
            .set(FINANCIAL_PERIODS.STARTING_AT, LocalDate.parse("2024-%02d-01".format(month)))
            .set(FINANCIAL_PERIODS.ENDING_AT, LocalDate.parse(endingAt))
            .set(FINANCIAL_PERIODS.STATUS, if (recorded) "CLOSED" else "OPEN")
            .execute()

        if (recorded) {
            dsl.execute(
                """
                INSERT INTO financial.period_results (external_id, version, created_on, id_financial_period, revenues, expenses, result)
                VALUES (gen_random_uuid(), 0, now(), ?, ?::numeric, ?::numeric, ?::numeric - ?::numeric)
                """.trimIndent(),
                id, revenues.toString(), expenses.toString(), revenues.toString(), expenses.toString()
            )
        }
    }

    companion object {
        private const val ENDPOINT_URL = "/private/v1/financial/financial-periods/creation-preview"
        private const val OPEN_PERIOD = "2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
        private const val EXPENSE = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        private const val INCOME = "fd17c780-50b0-4669-9c1c-272c6f5d3413"
        private const val COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        private const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
    }
}
