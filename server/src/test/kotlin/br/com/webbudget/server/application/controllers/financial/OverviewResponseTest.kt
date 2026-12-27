package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.io.ClassPathResource
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.context.jdbc.SqlMergeMode
import org.springframework.test.context.jdbc.SqlMergeMode.MergeMode.MERGE
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Sql("/sql/registration/clear-tables.sql")
@Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
@SqlMergeMode(MERGE)
class OverviewResponseTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @AfterEach
    fun clearInstanceSettings() {
        dsl.execute("DELETE FROM administration.instance_settings")
    }

    @Test
    @Sql(
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-compartments.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-card-purchases.sql"
    )
    fun `should answer the whole overview of a year and of every period`() {

        givenAnInstanceWithHistory()

        assertThat(overview("2024")).isEqualTo(expected("overview-year"))
        assertThat(overview("all")).isEqualTo(expected("overview-all"))
    }

    @Test
    fun `should answer the whole overview of an empty database`() {

        assertThat(overview("2024")).isEqualTo(expected("overview-empty-year"))
        assertThat(overview("all")).isEqualTo(expected("overview-empty-all"))
    }

    @Test
    @Sql(
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-compartments.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-card-purchases.sql"
    )
    fun `should answer the overview with at most twelve queries, the two of the session included`() {

        givenAnInstanceWithHistory()

        listOf("2024", "all").forEach { year ->
            queryCounter.reset()
            overview(year)
            assertThat(queryCounter.total()).isLessThanOrEqualTo(MAXIMUM_QUERIES)
        }
    }

    private fun givenAnInstanceWithHistory() {

        dsl.execute("UPDATE registration.classifications SET generic = true WHERE id = 9101")

        insertPeriod(9104L, "12/2023-01/2024", "2023-12-15", "2024-01-14", "CLOSED")
        insertPeriod(9105L, "03/2025", "2025-03-01", "2025-03-31", "CLOSED")
        insertPeriod(9106L, "03/2026", "2026-03-01", "2026-03-31", "OPEN")

        insertRecordedResult(9102L, "10000.00", "5000.00")
        insertRecordedResult(9104L, "100.00", "40.00")
        insertRecordedResult(9105L, "1000.00", "1500.00")

        createMovement("Salary", "INCOME", "8000.55", AUGUST)
        createMovement("Rent", "EXPENSE", "2500.10", AUGUST)
        createMovement("Gift", "INCOME", "300.00", DECEMBER)
        createMovement("Open bill", "EXPENSE", "70.00", DECEMBER, paid = false)

        closedPeriodWithExpense(9110L, "05/2023", "2023-05-01", "100.01")
        closedPeriodWithExpense(9111L, "06/2023", "2023-06-01", "100.02")
        closedPeriodWithExpense(9112L, "07/2023", "2023-07-01", "300.00")

        reconcile(informedBalance = "1000.00", shownBalance = "0.00")
        reconcile(informedBalance = "1100.00", shownBalance = "1000.00")
        reconcile(informedBalance = "1050.00", shownBalance = "1100.00")
        dsl.execute("UPDATE financial.wallet_entries SET created_on = '2024-08-15 10:00:00' WHERE origin = 'ADJUSTMENT'")
    }

    private fun overview(year: String): String = restTestClient.get()
        .uri("/private/v1/dashboards/overview?year=$year")
        .exchange()
        .expectStatus().isOk
        .expectBody(String::class.java)
        .returnResult()
        .responseBody!!

    private fun expected(name: String): String =
        ClassPathResource("/json/$name.json").getContentAsString(Charsets.UTF_8).trim()

    private fun reconcile(informedBalance: String, shownBalance: String) {
        restTestClient.post()
            .uri("/private/v1/financial/wallets/$OTHER_WALLET/reconciliations")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"informedBalance": $informedBalance, "shownBalance": $shownBalance, "reason": "Bank statement"}""")
            .exchange()
            .expectStatus().isCreated
    }

    private fun closedPeriodWithExpense(id: Long, name: String, startingAt: String, value: String) {

        val start = LocalDate.parse(startingAt)
        val period = insertPeriod(id, name, startingAt, start.withDayOfMonth(start.lengthOfMonth()).toString(), "OPEN")

        createMovement("Expense $name", "EXPENSE", value, period)

        dsl.execute("UPDATE registration.financial_periods SET status = 'CLOSED' WHERE id = ?", id)
    }

    private fun insertPeriod(id: Long, name: String, startingAt: String, endingAt: String, status: String): String {

        val externalId = UUID.nameUUIDFromBytes("period-$id".toByteArray())

        dsl.insertInto(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.ID, id)
            .set(FINANCIAL_PERIODS.EXTERNAL_ID, externalId)
            .set(FINANCIAL_PERIODS.VERSION, 0.toShort())
            .set(FINANCIAL_PERIODS.CREATED_ON, LocalDateTime.now())
            .set(FINANCIAL_PERIODS.NAME, name)
            .set(FINANCIAL_PERIODS.STARTING_AT, LocalDate.parse(startingAt))
            .set(FINANCIAL_PERIODS.ENDING_AT, LocalDate.parse(endingAt))
            .set(FINANCIAL_PERIODS.STATUS, status)
            .execute()

        return externalId.toString()
    }

    private fun insertRecordedResult(financialPeriodId: Long, revenues: String, expenses: String) {
        dsl.execute(
            """
            INSERT INTO financial.period_results (external_id, version, created_on, id_financial_period, revenues, expenses, result)
            VALUES (gen_random_uuid(), 0, now(), ?, ?::numeric, ?::numeric, ?::numeric - ?::numeric)
            """.trimIndent(),
            financialPeriodId, revenues, expenses, revenues, expenses
        )
    }

    private fun createMovement(name: String, type: String, value: String, period: String, paid: Boolean = true) {

        val classification = if (type == "INCOME") INCOME else EXPENSE
        val payment = if (paid) """, "payment": {"wallet": "$WALLET"}""" else ""

        restTestClient.post()
            .uri("/private/v1/financial/movements")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """
                {"name": "$name", "type": "$type", "value": $value, "financialPeriod": "$period",
                 "classification": "$classification", "costCenter": "$COST_CENTER"$payment}
                """.trimIndent()
            )
            .exchange()
            .expectStatus().isCreated
    }

    companion object {
        private const val MAXIMUM_QUERIES = 12
        private const val DECEMBER = "2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
        private const val AUGUST = "6248abb7-a8ad-4d2b-a0a4-0417b98cb008"
        private const val EXPENSE = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        private const val INCOME = "fd17c780-50b0-4669-9c1c-272c6f5d3413"
        private const val COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        private const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        private const val OTHER_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a05"
    }
}
