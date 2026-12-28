package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.financial.tables.references.TRANSFERS
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-imports.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class WalletImportSaveTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should save an account statement and leave the wallet with the balance the draft promised`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("SAVED")
            .jsonPath("$.savedOn").isNotEmpty
            .jsonPath("$.undoBlockers.length()").isEqualTo(0)

        assertThat(balance(9101L)).isEqualByComparingTo("1359.85")
        assertThat(balance(9103L)).isEqualByComparingTo("50.25")

        val salary = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9202L)).fetchSingle()
        val salaryPayment = dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(9202L)).fetchSingle()

        assertThat(salary.status).isEqualTo("PAID")
        assertThat(salaryPayment.method).isEqualTo("WALLET")
        assertThat(salaryPayment.idWallet).isEqualTo(9101L)
        assertThat(salaryPayment.paidOn).isEqualTo(LocalDate.of(2026, 11, 3))
        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9203L)).fetchSingle().status).isEqualTo("PAID")
        assertThat(dsl.selectFrom(INVOICES).where(INVOICES.ID.eq(9102L)).fetchSingle().status).isEqualTo("PAID")

        val created = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("ENERGIA FICTÍCIA S.A.")).fetchSingle()

        assertThat(created.type).isEqualTo("EXPENSE")
        assertThat(created.status).isEqualTo("PAID")
        assertThat(created.value).isEqualByComparingTo("89.90")
        assertThat(created.dueDate).isEqualTo(LocalDate.of(2026, 11, 5))
        assertThat(created.idFinancialPeriod).isEqualTo(9101L)

        val transfer = dsl.selectFrom(TRANSFERS).where(TRANSFERS.VALUE.eq(BigDecimal("50.25"))).fetchSingle()

        assertThat(transfer.idFromWallet).isEqualTo(9101L)
        assertThat(transfer.idToWallet).isEqualTo(9103L)
        assertThat(transfer.description).startsWith("Transferência enviada pelo Pix - MARIA FICTÍCIA DA SILVA")

        val saved = dsl.selectFrom(IMPORT_LINES).where(IMPORT_LINES.ID_IMPORT.eq(importId(id))).orderBy(IMPORT_LINES.POSITION).fetch()

        assertThat(saved[0].idCreatedTransfer).isEqualTo(transfer.id)
        assertThat(saved[3].idCreatedMovement).isEqualTo(created.id)
        assertThat(saved[4].idCreatedTransfer).isNull()
        assertThat(dsl.fetchCount(TRANSFERS)).isEqualTo(3)

        val shown = lines(id)

        assertThat(shown[0]["created"].asMap2()).containsExactly("TRANSFER")
        assertThat(shown[3]["created"].asMap2()).containsExactly("MOVEMENT")
        assertThat(shown[4]["created"]).isEqualTo(emptyList<Any>())

        assertThat(
            dsl.selectFrom(IMPORT_NAME_MEMORIES).where(IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("empresa ficticia ltda")).fetchSingle().idRecurringMovement
        ).isEqualTo(9202L)
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES, IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("ana exemplo"))).isEqualTo(0)
    }

    @Test
    fun `should create the movements by the sign of the line and not duplicate a transfer registered before`() {

        val id = upload("account-statement.ofx", wallet = WALLET)
        val all = lines(id)

        patchLine(id, all[2], """{"action": "CREATE", "costCenter": "$HOME_COST_CENTER", "classification": "$INCOME_CLASSIFICATION"}""")
            .expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val income = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("JOÃO EXEMPLO")).fetchSingle()

        assertThat(income.type).isEqualTo("INCOME")
        assertThat(income.value).isEqualByComparingTo("10.10")
        assertThat(balance(9101L)).isEqualByComparingTo("1369.95")
        assertThat(dsl.fetchCount(TRANSFERS)).isEqualTo(3)
    }

    @Test
    fun `should pay the divergent value, undo everything and bring the balances back`() {

        val id = upload("account-statement.ofx", wallet = WALLET)
        val all = lines(id)

        patchLine(id, all[3], """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "$GYM_MOVEMENT"}}""").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val gym = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9204L)).fetchSingle()

        assertThat(gym.status).isEqualTo("PAID")
        assertThat(gym.value).isEqualByComparingTo("89.90")
        assertThat(
            dsl.selectFrom(IMPORT_LINES).where(IMPORT_LINES.ID_IMPORT.eq(importId(id))).and(IMPORT_LINES.POSITION.eq(4)).fetchSingle().previousValue
        ).isEqualByComparingTo("80.00")

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("UNDONE")
            .jsonPath("$.undoneOn").isNotEmpty

        assertThat(balance(9101L)).isEqualByComparingTo("0.00")
        assertThat(balance(9103L)).isEqualByComparingTo("0.00")

        val restored = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9204L)).fetchSingle()

        assertThat(restored.status).isEqualTo("OPEN")
        assertThat(restored.value).isEqualByComparingTo("80.00")
        assertThat(restored.estimated).isFalse()
        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9202L)).fetchSingle().status).isEqualTo("OPEN")
        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(9203L)).fetchSingle().status).isEqualTo("OPEN")
        assertThat(dsl.selectFrom(INVOICES).where(INVOICES.ID.eq(9102L)).fetchSingle().status).isEqualTo("CLOSED")
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("ENERGIA FICTÍCIA S.A."))).isEqualTo(0)
        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(0)
        assertThat(dsl.fetchCount(TRANSFERS)).isEqualTo(4)
        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().status).isEqualTo("UNDONE")
        assertThat(dsl.selectFrom(IMPORT_LINES).where(IMPORT_LINES.ID_IMPORT.eq(importId(id))).fetch().mapNotNull { it.previousValue }).isEmpty()
        assertThat(dsl.fetchCount(WALLET_ENTRIES, WALLET_ENTRIES.ORIGIN.eq("REVERSAL"))).isEqualTo(3)

        upload("account-statement.ofx", wallet = WALLET)
    }

    @Test
    fun `should link the estimated movements with the statement value and give the estimate back on undo`() {

        val water = launchEstimate("Agua Exemplo", "100.00")
        val rent = launchEstimate("Aluguel Exemplo", "100.00", type = Movement.Type.INCOME)
        val gas = launchEstimate("Gas Exemplo", "100.00")

        rememberLink("agua exemplo ltda", water)
        rememberLink("inquilino exemplo", rent)
        rememberLink("gas exemplo ltda", gas)

        val id = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(
                Entry("estimate-1", "2024-11-20", "-125.00", "Agua Exemplo Ltda"),
                Entry("estimate-2", "2024-12-05", "-120.00", "Agua Exemplo Ltda"),
                Entry("estimate-3", "2024-12-06", "130.00", "Inquilino Exemplo"),
                Entry("estimate-4", "2024-12-07", "-100.00", "Gas Exemplo Ltda")
            )
        )
        val suggested = lines(id)

        assertThat(suggested.map { it["action"] }).containsExactly("CREATE", "LINK", "LINK", "LINK")
        assertThat(suggested.map { it["differentValue"] }).containsExactly(false, true, true, false)

        patchLine(id, suggested[0], """{"action": "IGNORE"}""").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        listOf(water to "120.00", rent to "130.00", gas to "100.00").forEach { (estimate, value) ->
            val movement = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(estimate.movementId)).fetchSingle()
            val payment = dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(estimate.movementId)).fetchSingle()

            assertThat(movement.status).isEqualTo("PAID")
            assertThat(movement.value).isEqualByComparingTo(value)
            assertThat(movement.estimated).isFalse()
            assertThat(payment.valuePaid).isEqualByComparingTo(value)
            assertThat(payment.discount).isEqualByComparingTo("0.00")
            assertThat(nextLaunchValue(estimate)).isEqualByComparingTo(value)
        }

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk

        listOf(water, rent, gas).forEach { estimate ->
            val movement = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(estimate.movementId)).fetchSingle()

            assertThat(movement.status).isEqualTo("OPEN")
            assertThat(movement.value).isEqualByComparingTo("100.00")
            assertThat(movement.estimated).isTrue()
        }

        val undone = dsl.selectFrom(IMPORT_LINES).where(IMPORT_LINES.ID_IMPORT.eq(importId(id))).fetch()

        assertThat(undone.map { it.previousEstimated }).containsOnly(false)
    }

    @Test
    fun `should give the estimates back on undo after the classification was deactivated`() {
        assertUndoGivesTheEstimatesBack { deactivateExpenseClassification() }
    }

    @Test
    fun `should give the estimates back on undo after the cost center was deactivated`() {
        assertUndoGivesTheEstimatesBack { deactivateHomeCostCenter() }
    }

    @Test
    fun `should block the undo when the estimate was paid again with another value`() {

        val gas = launchEstimate("Gas Exemplo", "100.00")

        rememberLink("gas exemplo ltda", gas)

        val id = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(Entry("again-1", "2024-12-07", "-100.00", "Gas Exemplo Ltda"))
        )

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        payAgainWithAnotherValue(gas, "135.00", """"wallet": "$WALLET"""")

        assertBlockers(id, "linked-entry-changed")
        assertThat(dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(gas.movementId)).fetchSingle().valuePaid)
            .isEqualByComparingTo("135.00")
    }

    @Test
    fun `should block the undo when a payment of the import was redone with another date or value`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val energy = dsl.select(MOVEMENTS.ID).from(MOVEMENTS).where(MOVEMENTS.NAME.eq("ENERGIA FICTÍCIA S.A.")).fetchSingle().value1()!!

        listOf(energy to "created-movement-changed", 9202L to "linked-entry-changed", 9203L to "linked-entry-changed")
            .forEach { (movementId, reason) ->
                val payment = dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(movementId)).fetchSingle()
                val paidOn = payment.paidOn!!
                val valuePaid = payment.valuePaid!!

                dsl.update(PAYMENTS).set(PAYMENTS.PAID_ON, paidOn.plusDays(1)).where(PAYMENTS.ID_MOVEMENT.eq(movementId)).execute()

                assertBlockers(id, reason)

                dsl.update(PAYMENTS)
                    .set(PAYMENTS.PAID_ON, paidOn)
                    .set(PAYMENTS.DISCOUNT, BigDecimal.ONE)
                    .set(PAYMENTS.VALUE_PAID, valuePaid.subtract(BigDecimal.ONE))
                    .where(PAYMENTS.ID_MOVEMENT.eq(movementId))
                    .execute()

                assertBlockers(id, reason)

                dsl.update(PAYMENTS)
                    .set(PAYMENTS.DISCOUNT, BigDecimal.ZERO)
                    .set(PAYMENTS.VALUE_PAID, valuePaid)
                    .where(PAYMENTS.ID_MOVEMENT.eq(movementId))
                    .execute()
            }

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk
    }

    @Test
    fun `should undo an untouched invoice payment of a value different from the line`() {

        val id = upload("account-statement.ofx", wallet = WALLET)
        val all = lines(id)

        patchLine(id, all[5], """{"action": "IGNORE"}""").expectStatus().isOk
        patchLine(id, all[4], """{"action": "INVOICE_PAYMENT", "link": {"kind": "MOVEMENT", "id": "$INVOICE_PAYMENT_MOVEMENT"}}""")
            .expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        assertThat(dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(9203L)).fetchSingle().valuePaid)
            .isEqualByComparingTo("1500.00")

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk
    }

    @Test
    fun `should tell how many of the linked lines are transfers before and after saving and undoing`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        assertLinked(id, linked = 3, linkedTransfers = 1)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk
            .expectBody().jsonPath("$.result.linkedTransfers").isEqualTo(1)
        assertLinked(id, linked = 3, linkedTransfers = 1)

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk
        assertLinked(id, linked = 3, linkedTransfers = 1)
    }

    private fun assertLinked(id: String, linked: Int, linkedTransfers: Int) {
        restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.result.linked").isEqualTo(linked)
            .jsonPath("$.result.linkedTransfers").isEqualTo(linkedTransfers)
    }

    @Test
    fun `should block the undo when a wallet of a created transfer was deactivated`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        listOf(9101L, 9103L).forEach { walletId ->
            dsl.update(WALLETS).set(WALLETS.ACTIVE, false).where(WALLETS.ID.eq(walletId)).execute()

            restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
                .expectStatus().isOk
                .expectBody()
                .jsonPath("$.undoBlockers.length()").isEqualTo(1)
                .jsonPath("$.undoBlockers[0].reason").isEqualTo("created-transfer-wallet-inactive")
                .jsonPath("$.undoBlockers[0].position").isEqualTo(1)
                .jsonPath("$.undoBlockers[0].name").isNotEmpty

            assertBlockers(id, "created-transfer-wallet-inactive")

            dsl.update(WALLETS).set(WALLETS.ACTIVE, true).where(WALLETS.ID.eq(walletId)).execute()
        }

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk
    }

    @Test
    fun `should block the undo when a created movement was moved to a period that was closed`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        dsl.update(MOVEMENTS).set(MOVEMENTS.ID_FINANCIAL_PERIOD, 9102L).where(MOVEMENTS.NAME.eq("ENERGIA FICTÍCIA S.A.")).execute()

        assertBlockers(id, "created-period-not-open")
    }

    private fun assertUndoGivesTheEstimatesBack(change: () -> Unit) {

        val water = launchEstimate("Agua Exemplo", "100.00")
        val gas = launchEstimate("Gas Exemplo", "100.00")

        rememberLink("agua exemplo ltda", water)
        rememberLink("gas exemplo ltda", gas)

        val id = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(
                Entry("inactive-1", "2024-12-05", "-120.00", "Agua Exemplo Ltda"),
                Entry("inactive-2", "2024-12-07", "-100.00", "Gas Exemplo Ltda")
            )
        )

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        change()

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk

        assertOpenEstimate(water)
        assertOpenEstimate(gas)
    }

    private fun assertOpenEstimate(estimate: LaunchedEstimate) {

        val movement = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(estimate.movementId)).fetchSingle()

        assertThat(movement.status).isEqualTo("OPEN")
        assertThat(movement.value).isEqualByComparingTo("100.00")
        assertThat(movement.estimated).isTrue()
    }

    @Test
    fun `should refuse to save an account statement that is not ready to be saved`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        patchLine(id, lines(id)[0], """{"action": "CREATE"}""").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("import-with-pending-lines")
            .jsonPath("$.parameters.pending").isEqualTo(1)

        patchLine(id, lines(id)[0], """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}""").expectStatus().isOk

        dsl.update(WALLETS).set(WALLETS.ACTIVE, false).where(WALLETS.ID.eq(9101L)).execute()

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().isBadRequest("inactive-wallet")

        assertThat(dsl.fetchCount(TRANSFERS)).isEqualTo(2)
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.STATUS.eq("PAID"))).isEqualTo(0)
    }

    @Test
    fun `should refuse to undo and list what prevents it`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val created = dsl.select(MOVEMENTS.EXTERNAL_ID).from(MOVEMENTS).where(MOVEMENTS.NAME.eq("ENERGIA FICTÍCIA S.A.")).fetchSingle().value1()
        val transfer = dsl.select(TRANSFERS.EXTERNAL_ID).from(TRANSFERS).where(TRANSFERS.VALUE.eq(BigDecimal("50.25"))).fetchSingle().value1()

        restTestClient.patch().uri("/private/v1/financial/movements/$created/undo-payment").exchange().expectStatus().isOk
        restTestClient.post().uri("/private/v1/financial/transfers/$transfer/return").exchange().expectStatus().isCreated

        assertBlockers(id, "created-transfer-changed", "created-movement-changed")

        dsl.deleteFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.`in`(9202L, 9203L)).execute()
        dsl.update(FINANCIAL_PERIODS).set(FINANCIAL_PERIODS.STATUS, "CLOSED").where(FINANCIAL_PERIODS.ID.eq(9101L)).execute()

        assertBlockers(
            id,
            "financial-period-not-open", "created-transfer-changed", "linked-entry-changed", "created-movement-changed", "linked-entry-changed"
        )

        dsl.update(FINANCIAL_PERIODS).set(FINANCIAL_PERIODS.STATUS, "OPEN").where(FINANCIAL_PERIODS.ID.eq(9101L)).execute()
        dsl.update(FINANCIAL_PERIODS).set(FINANCIAL_PERIODS.STATUS, "CLOSED").where(FINANCIAL_PERIODS.ID.eq(9103L)).execute()

        assertBlockers(
            id,
            "created-transfer-changed", "linked-entry-changed", "created-movement-changed", "linked-entry-changed"
        )
    }

    @Test
    fun `should block the undo when the period of a linked movement was closed`() {

        val id = upload("account-statement.ofx", wallet = WALLET)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        dsl.update(FINANCIAL_PERIODS).set(FINANCIAL_PERIODS.STATUS, "CLOSED").where(FINANCIAL_PERIODS.ID.eq(9103L)).execute()

        assertBlockers(id, "linked-period-not-open", "linked-period-not-open")
    }

    @Suppress("UNCHECKED_CAST")
    private fun Any?.asMap2(): List<Any?> = (this as List<Map<String, Any?>>).map { it["kind"] }

    private fun rememberLink(name: String, estimate: LaunchedEstimate) {
        dsl.insertInto(IMPORT_NAME_MEMORIES)
            .set(IMPORT_NAME_MEMORIES.EXTERNAL_ID, UUID.randomUUID())
            .set(IMPORT_NAME_MEMORIES.VERSION, 0)
            .set(IMPORT_NAME_MEMORIES.CREATED_ON, LocalDateTime.now())
            .set(IMPORT_NAME_MEMORIES.TARGET, "WALLET")
            .set(IMPORT_NAME_MEMORIES.NORMALIZED_NAME, name)
            .set(IMPORT_NAME_MEMORIES.ACTION, "LINK")
            .set(IMPORT_NAME_MEMORIES.ID_RECURRING_MOVEMENT, estimate.recurringId)
            .execute()
    }

    private fun balance(walletId: Long): BigDecimal =
        dsl.select(WALLETS.CURRENT_BALANCE).from(WALLETS).where(WALLETS.ID.eq(walletId)).fetchSingle().value1()!!

    private fun importId(id: String): Long =
        dsl.select(IMPORTS.ID).from(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().value1()!!

    private fun assertBlockers(id: String, vararg reasons: String) {

        var blockers: List<Map<String, Any?>> = emptyList()

        restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
            .expectStatus().isOk
            .expectBody(Map::class.java)
            .value { body ->
                @Suppress("UNCHECKED_CAST")
                blockers = body!!["undoBlockers"] as List<Map<String, Any?>>
            }

        assertThat(blockers.map { it["reason"] }).containsExactly(*reasons)

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").contentType(MediaType.APPLICATION_JSON).exchange().isConflict("import-undo-blocked")
    }
}
