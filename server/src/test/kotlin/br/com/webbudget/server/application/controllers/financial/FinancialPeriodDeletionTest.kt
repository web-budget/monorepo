package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import br.com.webbudget.server.utilities.assertTotal
import br.com.webbudget.server.utilities.insertPeriod
import br.com.webbudget.server.utilities.postJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Sql("/sql/registration/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class FinancialPeriodDeletionTest : BaseMovementTest() {

    @Test
    fun `should refuse to delete a closed period even when it is the latest one`() {

        dsl.update(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.STATUS, "CLOSED")
            .where(FINANCIAL_PERIODS.ID.eq(OPEN_PERIOD_DATABASE_ID))
            .execute()

        assertRefused(OPEN_PERIOD, "financial-period-not-open")
    }

    @Test
    fun `should refuse to delete a period followed by an open one, before looking at its movements`() {

        createMovement("Water", EXPIRED_PERIOD)

        assertRefused(EXPIRED_PERIOD, "financial-period-not-latest")
    }

    @Test
    fun `should refuse to delete a period followed by a closed one`() {

        dsl.insertPeriod(9104L, "01/2025", LocalDate.of(2025, 1, 1), LocalDate.of(2025, 1, 31), "CLOSED")

        assertRefused(OPEN_PERIOD, "financial-period-not-latest")
    }

    @Test
    fun `should refuse to delete a period with an open movement`() {

        createMovement("Water", OPEN_PERIOD)

        assertRefused(OPEN_PERIOD, "financial-period-with-movements")
    }

    @Test
    fun `should refuse to delete a period with a paid movement`() {

        pay(createMovement("Water", OPEN_PERIOD)).expectStatus().isOk

        assertRefused(OPEN_PERIOD, "financial-period-with-movements")
    }

    @Test
    @Sql(
        "/sql/registration/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-card-purchases.sql"
    )
    @Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should refuse to delete a period with card purchases`() {

        assertRefused(OPEN_PERIOD, "financial-period-with-purchases")

        createMovement("Water", OPEN_PERIOD)

        assertRefused(OPEN_PERIOD, "financial-period-with-movements")
    }

    @Test
    fun `should refuse to delete a period whose recurring launch was moved to another period`() {

        launchAndMoveAway()

        assertRefused(OPEN_PERIOD, "financial-period-with-moved-launches")
    }

    @Test
    @Sql(
        "/sql/registration/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-card-purchases.sql"
    )
    @Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should report the card purchases before the moved recurring launches`() {

        launchAndMoveAway()

        assertThat(dsl.fetchCount(CARD_PURCHASES)).isEqualTo(3)
        assertRefused(OPEN_PERIOD, "financial-period-with-purchases")
    }

    @Test
    @Sql(
        "/sql/registration/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should delete the latest period along with its empty invoices and imports`() {

        insertImport(card = 9101L, status = "SAVED")
        insertImport(card = 9102L, status = "READY")

        delete(OPEN_PERIOD).expectStatus().isOk

        assertThat(dsl.fetchCount(INVOICES, INVOICES.ID_FINANCIAL_PERIOD.eq(OPEN_PERIOD_DATABASE_ID))).isZero()
        assertThat(dsl.fetchCount(IMPORTS)).isZero()
    }

    @Test
    fun `should delete a period with an undone payment keeping the wallet statement`() {

        val movement = createMovement("Water", OPEN_PERIOD)
        pay(movement).expectStatus().isOk
        undoPayment(movement).expectStatus().isOk
        restTestClient.delete().uri("$ENDPOINT_URL/$movement").exchange().expectStatus().isOk

        pay(createMovement("Power", EXPIRED_PERIOD)).expectStatus().isOk

        val balance = balanceOf(WALLET_DATABASE_ID)
        val statement = statementLines()

        delete(OPEN_PERIOD).expectStatus().isOk

        assertThat(statement).hasSize(3)
        assertThat(statementLines()).isEqualTo(statement)
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo(balance)
        assertThat(statementPeriods()).containsExactly(null, null, EXPIRED_PERIOD_DATABASE_ID)
        restTestClient.assertTotal("/private/v1/financial/wallets/$WALLET/statement", 3)
    }

    @Test
    fun `should launch the recurring movements again when the deleted period is created again`() {

        createRecurring("Phone", autoLaunch = true, extra = """, "installments": 2""")

        val first = createPeriod()
        assertRefused(first, "financial-period-with-movements")

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId
        restTestClient.delete().uri("$ENDPOINT_URL/$movement").exchange().expectStatus().isOk
        delete(first).expectStatus().isOk

        createPeriod()

        assertThat(dsl.fetchSingle(MOVEMENTS).name).isEqualTo("Phone 1/2")
    }

    @Test
    fun `should tell whether there is a period after each one`() {

        assertLatest(OPEN_PERIOD, true)
        assertLatest(EXPIRED_PERIOD, false)

        restTestClient.get()
            .uri("$PERIODS/active?sort=startingAt,asc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].latest").isEqualTo(false)
            .jsonPath("$.content[1].latest").isEqualTo(true)

        restTestClient.put()
            .uri("$PERIODS/$EXPIRED_PERIOD")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Renamed"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.latest").isEqualTo(false)
    }

    private fun createMovement(name: String, period: String): String {

        createMovement(createBody(name = name, period = period)).expectStatus().isCreated

        return dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq(name)).fetchSingle().externalId.toString()
    }

    private fun createRecurring(name: String, autoLaunch: Boolean, extra: String = "") {
        restTestClient.postJson(
            RECURRING,
            """
            {"name": "$name", "type": "EXPENSE", "valueKind": "FIXED", "value": 39.90, "autoLaunch": $autoLaunch,
             "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$HEALTH_COST_CENTER"$extra}
            """.trimIndent()
        ).expectStatus().isCreated
    }

    private fun launchAndMoveAway() {

        createRecurring("Streaming", autoLaunch = false)
        val recurring = dsl.selectFrom(RECURRING_MOVEMENTS).fetchSingle().externalId

        restTestClient.postJson(
            "$RECURRING/launch",
            """{"financialPeriod": "$OPEN_PERIOD", "recurringMovements": [{"id": "$recurring"}]}"""
        ).expectStatus().isOk

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$movement/move")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"financialPeriod": "$EXPIRED_PERIOD"}""")
            .exchange()
            .expectStatus().isOk
    }

    private fun createPeriod(): String {

        restTestClient.postJson(PERIODS, """{"name": "01/2025", "startingAt": "2025-01-01", "endingAt": "2025-01-31"}""")
            .expectStatus().isCreated

        return dsl.selectFrom(FINANCIAL_PERIODS)
            .where(FINANCIAL_PERIODS.NAME.eq("01/2025"))
            .fetchSingle()
            .externalId
            .toString()
    }

    private fun insertImport(card: Long, status: String) {
        dsl.insertInto(IMPORTS)
            .set(IMPORTS.EXTERNAL_ID, UUID.randomUUID())
            .set(IMPORTS.VERSION, 0.toShort())
            .set(IMPORTS.CREATED_ON, LocalDateTime.now())
            .set(IMPORTS.ID_FINANCIAL_PERIOD, OPEN_PERIOD_DATABASE_ID)
            .set(IMPORTS.TARGET, "CARD")
            .set(IMPORTS.ID_CARD, card)
            .set(IMPORTS.FILE_NAME, "statement.ofx")
            .set(IMPORTS.STATUS, status)
            .execute()
    }

    private fun statementLines(): List<List<Any?>> = dsl.selectFrom(WALLET_ENTRIES)
        .orderBy(WALLET_ENTRIES.ID)
        .fetch { entry ->
            listOf(
                entry.name,
                entry.direction,
                entry.origin,
                entry.value,
                entry.previousBalance,
                entry.resultingBalance,
                entry.idWallet
            )
        }

    private fun statementPeriods(): List<Long?> = dsl.selectFrom(WALLET_ENTRIES)
        .orderBy(WALLET_ENTRIES.ID)
        .fetch(WALLET_ENTRIES.ID_FINANCIAL_PERIOD)

    private fun delete(period: String): ResponseSpec = restTestClient.delete().uri("$PERIODS/$period").exchange()

    private fun assertRefused(period: String, error: String) {
        delete(period)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo(error)
    }

    private fun assertLatest(period: String, latest: Boolean) {
        restTestClient.get()
            .uri("$PERIODS/$period")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.latest").isEqualTo(latest)
    }

    companion object {
        private const val EXPIRED_PERIOD_DATABASE_ID = 9103L
        private const val PERIODS = "/private/v1/financial/financial-periods"
        private const val RECURRING = "/private/v1/financial/recurring-movements"
    }
}
