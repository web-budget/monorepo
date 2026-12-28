package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.TRANSFERS
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import br.com.webbudget.server.utilities.postJson
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.time.LocalDate
import java.util.UUID

@Sql(
    "/sql/registration/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-import-compartments.sql"
)
@Sql("/sql/financial/clear-tables.sql", "/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class FinancialPeriodImportDeletionTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should refuse to delete a period with an import that launched a transfer until it is undone`() {

        val period = createPeriod()
        val id = draftAccount(period, debit("-50.00"))

        classify(id, 0, """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""")
        save(id)

        assertUndoableImports(period, 1)
        assertRefused(period)

        undo(id)

        assertUndoableImports(period, 0)
        delete(period).expectStatus().isOk
        assertThat(dsl.fetchCount(IMPORTS)).isZero()
    }

    @Test
    fun `should refuse to delete a period with an import that moved money of a compartment until it is undone`() {

        val period = createPeriod()
        val id = draftAccount(period, Entry("resgate", "2025-01-06", "25.00", "Resgate ficticio"))

        classify(id, 0, """{"action": "COMPARTMENT", "compartment": "$COMPARTMENT"}""")
        save(id)

        assertRefused(period)

        undo(id)

        delete(period).expectStatus().isOk
    }

    @Test
    fun `should answer by the import when its movements can still be undone`() {

        val period = createPeriod()
        val id = draftAccount(period, debit("-30.00"))

        classify(id, 0, CREATE)
        save(id)

        assertRefused(period)

        undo(id)

        delete(period).expectStatus().isOk
    }

    @Test
    fun `should refuse to delete a period with an import that purchased on a card until it is undone`() {

        val period = createPeriod()
        val id = draftCard(period, "-40.00")

        classify(id, 0, CREATE)
        save(id)

        assertRefused(period)

        undo(id)

        delete(period).expectStatus().isOk
    }

    @Test
    fun `should refuse to delete a period with an import that only paid a movement of another period`() {

        val period = createPeriod()
        restTestClient.postJson(
            MOVEMENTS_URL,
            """{"name": "Academia ficticia", "type": "EXPENSE", "value": 45.00, "dueDate": "2025-01-05",
                "financialPeriod": "$OPEN_PERIOD", "classification": "$EXPENSE_CLASSIFICATION",
                "costCenter": "$HOME_COST_CENTER"}"""
        ).expectStatus().isCreated
        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId
        val id = draftAccount(period, debit("-45.00"))

        classify(id, 0, """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "$movement"}}""")
        save(id)

        assertRefused(period)
    }

    @Test
    fun `should answer by the movements when the import can no longer be undone`() {

        val period = createPeriod()
        val id = draftAccount(period, debit("-30.00"))

        classify(id, 0, CREATE)
        save(id)

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId
        restTestClient.patch().uri("$MOVEMENTS_URL/$movement/undo-payment").exchange().expectStatus().isOk

        assertUndoableImports(period, 0)
        delete(period).isBadRequest("financial-period-with-movements")
    }

    @Test
    fun `should refuse a period that is not the latest before looking at its imports`() {

        val period = createPeriod()
        val id = draftAccount(period, debit("-50.00"))

        classify(id, 0, """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""")
        save(id)

        restTestClient.postJson(PERIODS, """{"name": "02/2025", "startingAt": "2025-02-01", "endingAt": "2025-02-28"}""")
            .expectStatus().isCreated

        delete(period).isBadRequest("financial-period-not-latest")
    }

    @Test
    fun `should not count an import that ignored every line or only linked a transfer registered before`() {

        val period = createPeriod()
        restTestClient.postJson(TRANSFERS_URL, """{"fromWallet": "$WALLET", "toWallet": "$OTHER_WALLET", "value": 70.00}""")
            .expectStatus().isCreated
        val transfer = dsl.selectFrom(TRANSFERS).fetchSingle().externalId
        val id = draftAccount(period, debit("-70.00", LocalDate.now()), debit("-10.00", LocalDate.now()))

        classify(id, 0, """{"action": "LINK", "link": {"kind": "TRANSFER", "id": "$transfer"}}""")
        classify(id, 1, IGNORE)
        save(id)

        assertUndoableImports(period, 0)
        delete(period).expectStatus().isOk
    }

    @Test
    fun `should count a link to a card purchase only when undoing it would change something`() {

        val period = createPeriod()
        restTestClient.postJson(
            "/private/v1/financial/card-purchases",
            """{"name": "Mercado ficticio", "value": 40.00, "card": "$CARD", "financialPeriod": "$period",
                "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$HOME_COST_CENTER"}"""
        ).expectStatus().isCreated
        val link = """{"action": "LINK", "link": {"kind": "PURCHASE", "id": "${dsl.selectFrom(CARD_PURCHASES).fetchSingle().externalId}"}}"""

        val same = draftCard(period, "-40.00")
        classify(same, 0, link)
        save(same)

        assertUndoableImports(period, 0)

        undo(same)
        val reimbursed = draftCard(period, "-40.00")
        classify(reimbursed, 0, link)
        restTestClient.put()
            .uri("$IMPORTS_URL/$reimbursed/reimbursement")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """{"name": "Reembolso ficticio", "value": 10.00, "costCenter": "$HOME_COST_CENTER",
                    "classification": "$INCOME_CLASSIFICATION"}"""
            )
            .exchange()
            .expectStatus().isOk
        save(reimbursed)

        assertUndoableImports(period, 1)

        undo(reimbursed)
        val changed = draftCard(period, "-41.50")
        classify(changed, 0, link)
        save(changed)

        assertUndoableImports(period, 1)
    }

    @Test
    fun `should not count an import that can no longer be undone`() {

        val period = createPeriod()
        val id = draftAccount(period, debit("-50.00"))

        classify(id, 0, """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""")
        save(id)

        val transfer = dsl.selectFrom(TRANSFERS).fetchSingle().externalId
        restTestClient.post().uri("$TRANSFERS_URL/$transfer/return").exchange().expectStatus().isCreated

        assertUndoableImports(period, 0)
        delete(period).expectStatus().isOk
    }

    @Test
    fun `should delete the undone, failed and draft imports along with the period`() {

        val period = createPeriod()

        val undone = draftAccount(period, debit("-50.00"))
        classify(undone, 0, """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""")
        save(undone)
        undo(undone)

        val failed = draftAccount(period, debit("-20.00"))
        dsl.update(IMPORTS)
            .set(IMPORTS.STATUS, "FAILED")
            .set(IMPORTS.ERROR, "import-processing-failed")
            .where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(failed)))
            .execute()

        draftAccount(period, debit("-15.00"))

        assertUndoableImports(period, 0)
        delete(period).expectStatus().isOk
        assertThat(dsl.fetchCount(IMPORTS)).isZero()
    }

    @Test
    fun `should tell how many imports can be undone only in the detail of the period`() {

        val period = createPeriod()

        listOf("-50.00", "-60.00").forEach { amount ->
            val id = draftAccount(period, debit(amount))
            classify(id, 0, """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""")
            save(id)
        }

        assertUndoableImports(period, 2)

        restTestClient.put()
            .uri("$PERIODS/$period")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Renamed"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.undoableImports").isEqualTo(2)

        queryCounter.reset()

        listOf("$PERIODS/active", "$PERIODS?status=OPEN").forEach { uri ->
            restTestClient.get().uri(uri).exchange()
                .expectStatus().isOk
                .expectBody()
                .jsonPath("$.content[0].id").exists()
                .jsonPath("$.content[0].undoableImports").doesNotExist()
        }

        assertThat(queryCounter.selectsOn("imports")).isZero()

        assertUndoableImports(period, 2)

        assertThat(queryCounter.selectsOn("imports")).isPositive()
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

    private fun debit(amount: String, date: LocalDate = LocalDate.of(2025, 1, 5)) =
        Entry("debit$amount", date.toString(), amount, "Lancamento ficticio $amount")

    private fun draftAccount(period: String, vararg entries: Entry): String =
        upload("account.ofx", wallet = WALLET, period = period, content = accountStatement(*entries))

    private fun draftCard(period: String, amount: String): String =
        upload("card.ofx", card = CARD, period = period, content = statement(debit(amount)))

    private fun classify(id: String, line: Int, change: String) {
        patchLine(id, lines(id)[line], change).expectStatus().isOk
    }

    private fun save(id: String) {
        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk
    }

    private fun undo(id: String) {
        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk
    }

    private fun delete(period: String): ResponseSpec = restTestClient.delete().uri("$PERIODS/$period").exchange()

    private fun assertRefused(period: String) {
        delete(period).isBadRequest("financial-period-with-undoable-imports")
    }

    private fun assertUndoableImports(period: String, quantity: Int) {
        restTestClient.get().uri("$PERIODS/$period").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.undoableImports").isEqualTo(quantity)
    }

    companion object {
        private const val PERIODS = "/private/v1/financial/financial-periods"
        private const val TRANSFERS_URL = "/private/v1/financial/transfers"
        private const val MOVEMENTS_URL = "/private/v1/financial/movements"
        private const val COMPARTMENT = "c0a1e9a0-0000-4000-8000-000000009301"
        private const val CREATE =
            """{"action": "CREATE", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        private const val IGNORE = """{"action": "IGNORE"}"""
    }
}
