package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.math.BigDecimal

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class CardRefundImportTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should keep a credit ignored by default and allow only to create or ignore it`() {

        val id = upload(
            "card.ofx",
            card = OTHER_CARD,
            content = statement(
                Entry("deposit", "2024-11-15", "-150.00", "Loja Exemplo"),
                Entry("refund", "2024-11-20", "100.00", "Estorno Loja Exemplo"),
                Entry("received", "2024-11-25", "500.00", "Pagamento recebido")
            )
        )
        val (purchase, refund, received) = lines(id)

        assertThat(refund["action"]).isEqualTo("IGNORE")
        assertThat(refund["ignoreReason"].asMap()).isEqualTo(mapOf("code" to "credit"))
        assertThat(refund["allowedActions"]).isEqualTo(listOf("CREATE", "IGNORE"))
        assertThat(received["allowedActions"]).isEqualTo(listOf("IGNORE"))
        assertThat(purchase["allowedActions"]).isEqualTo(
            listOf("CREATE", "LINK", "LAUNCH_RECURRING", "CREATE_RECURRING", "IGNORE")
        )

        listOf("LINK", "LAUNCH_RECURRING", "CREATE_RECURRING").forEach { action ->
            patchLine(id, refund, """{"action": "$action"}""").isBadRequest("import-action-not-allowed")
        }

        patchLine(id, received, """{"action": "CREATE"}""").isBadRequest("import-action-not-allowed")
        patchLine(id, refund, """{"action": "CREATE"}""").expectStatus().isOk
    }

    @Test
    fun `should keep every action of a debit that the file names as a received payment`() {

        val id = upload(
            "card.ofx",
            card = OTHER_CARD,
            content = statement(Entry("reversed", "2024-11-25", "-500.00", "Pagamento recebido revertido"))
        )

        assertThat(lines(id).single()["allowedActions"]).isEqualTo(
            listOf("CREATE", "LINK", "LAUNCH_RECURRING", "CREATE_RECURRING", "IGNORE")
        )
    }

    @Test
    fun `should classify a credit of the card as an expense`() {

        val id = draft()
        val refund = lines(id)[1]

        patchLine(id, refund, """{"action": "CREATE", "classification": "$INCOME_CLASSIFICATION"}""")
            .isBadRequest("classification-type-mismatch")

        patchLine(id, refund, """{"action": "CREATE", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
    }

    @Test
    fun `should save the refund as a negative line of the invoice and take it from the usage of the period`() {

        val id = draft()

        assertSummary(id, afterSave = 150.0, ignoredCredits = 100.0)

        classify(id, 1)

        assertSummary(id, afterSave = 50.0, ignoredCredits = 0.0)

        putReimbursement(id, "60.00")
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.error").isEqualTo("import-reimbursement-exceeds-invoice")

        save(id).expectStatus().isOk

        assertThat(purchaseValues()).containsExactlyInAnyOrder(BigDecimal("150.00"), BigDecimal("-100.00"))

        val shown = lines(id)[1]["created"] as List<*>

        assertThat(shown.map { it.asMap()["value"] }).containsExactly(-100.0)

        restTestClient.get().uri("/private/v1/financial/card-purchases?sort=value").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].value").isEqualTo(-100.0)

        restTestClient.get().uri("/private/v1/dashboards/period?financialPeriod=$OPEN_PERIOD").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.budget[?(@.costCenter.id == '$HOME_COST_CENTER')].expense.used").isEqualTo(130.0)

        restTestClient.get().uri("/private/v1/dashboards/composition?year=2024").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.expenses").isEqualTo(295.5)
            .jsonPath("$.classifications[?(@.costCenter == '$HOME_COST_CENTER')].value").isEqualTo(130.0)
    }

    @Test
    fun `should accept a refund of what the invoice already has`() {

        val id = upload(
            "card.ofx",
            card = CARD,
            content = statement(Entry("refund", "2024-11-20", "100.00", "Estorno Loja Exemplo"))
        )

        classify(id, 0)
        save(id).expectStatus().isOk

        assertThat(purchaseValues(FIRST_INVOICE).sumOf { it }).isEqualByComparingTo("25.50")
    }

    @Test
    fun `should refuse to save when the credits empty the invoice or go beyond it`() {

        val id = upload(
            "card.ofx",
            card = OTHER_CARD,
            content = statement(
                Entry("deposit", "2024-11-15", "-150.00", "Loja Exemplo"),
                Entry("refund", "2024-11-20", "150.00", "Estorno Loja Exemplo")
            )
        )

        classify(id, 0)
        classify(id, 1)

        assertRefusedAbove(id, 0.0)

        patchLine(id, lines(id)[0], """{"action": "IGNORE"}""").expectStatus().isOk

        assertRefusedAbove(id, -150.0)

        assertThat(purchaseValues()).isEmpty()

        patchLine(id, lines(id)[1], """{"action": "IGNORE"}""").expectStatus().isOk
        classify(id, 0)

        save(id).expectStatus().isOk
    }

    @Test
    fun `should undo both lines and keep the sign when the refund is edited`() {

        val id = draft()

        classify(id, 1)
        save(id).expectStatus().isOk

        val refund = (lines(id)[1]["created"] as List<*>).single().asMap()["id"]

        editPurchase(refund, "90.00")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(-90.0)

        assertThat(purchaseValues()).containsExactlyInAnyOrder(BigDecimal("150.00"), BigDecimal("-90.00"))

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange()
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.parameters.blockers[0].reason").isEqualTo("created-purchase-changed")

        editPurchase(refund, "100.00").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk

        assertThat(purchaseValues()).isEmpty()
    }

    @Test
    fun `should never remember the name of a credit`() {

        val id = upload(
            "card.ofx",
            card = OTHER_CARD,
            content = statement(
                Entry("deposit", "2024-11-15", "-150.00", "Loja Exemplo"),
                Entry("refund", "2024-11-20", "100.00", "Loja Exemplo"),
                Entry("alone", "2024-11-21", "10.00", "Estorno Avulso Exemplo")
            )
        )

        classify(id, 0)
        classify(id, 1, HEALTH_COST_CENTER)
        classify(id, 2)

        save(id).expectStatus().isOk

        val memories = dsl.selectFrom(IMPORT_NAME_MEMORIES).fetch()

        assertThat(memories.map { it.normalizedName }).containsExactly("loja exemplo")
        assertThat(memories.single().idCostCenter).isEqualTo(HOME_COST_CENTER_ID)
    }

    @Test
    fun `should not offer a refund as a purchase to link`() {

        val id = draft()

        classify(id, 1)
        save(id).expectStatus().isOk

        val next = upload(
            "later.ofx",
            card = OTHER_CARD,
            content = statement(Entry("later", "2024-11-28", "-100.00", "Outra Compra Exemplo"))
        )

        val names = candidates(next, lines(next).single(), "action" to "LINK").map { it["name"] }

        assertThat(names).contains("Loja Exemplo").doesNotContain("Estorno Loja Exemplo")
    }

    @Test
    fun `should only accept a negative purchase that did not come from a movement`() {

        assertThatThrownBy { insertPurchase("0", "NULL") }.hasMessageContaining("ck_card_purchases_on_value")
        assertThatThrownBy { insertPurchase("-10", MOVEMENT_ID) }.hasMessageContaining("ck_card_purchases_on_value")

        insertPurchase("-10", "NULL")
    }

    private fun draft(): String = upload(
        "card.ofx",
        card = OTHER_CARD,
        content = statement(
            Entry("deposit", "2024-11-15", "-150.00", "Loja Exemplo"),
            Entry("refund", "2024-11-20", "100.00", "Estorno Loja Exemplo")
        )
    ).also { classify(it, 0) }

    private fun classify(id: String, position: Int, costCenter: String = HOME_COST_CENTER) {
        patchLine(
            id,
            lines(id)[position],
            """{"action": "CREATE", "costCenter": "$costCenter", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk
    }

    private fun save(id: String) = restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()

    private fun assertRefusedAbove(id: String, invoiceAfterSave: Double) {
        save(id)
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("import-credits-exceed-invoice")
            .jsonPath("$.parameters.invoiceAfterSave").isEqualTo(invoiceAfterSave)
    }

    private fun assertSummary(id: String, afterSave: Double, ignoredCredits: Double) {
        restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.warnings.afterSave").isEqualTo(afterSave)
            .jsonPath("$.warnings.ignoredCredits").isEqualTo(ignoredCredits)
    }

    private fun purchaseValues(invoice: Long = OTHER_INVOICE): List<BigDecimal> = dsl
        .select(CARD_PURCHASES.VALUE)
        .from(CARD_PURCHASES)
        .where(CARD_PURCHASES.ID_INVOICE.eq(invoice))
        .fetch { record -> record.value1()!! }

    private fun putReimbursement(id: String, value: String) = restTestClient.put()
        .uri("$IMPORTS_URL/$id/reimbursement")
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            """{"name": "Reembolso exemplo", "value": $value, "costCenter": "$HOME_COST_CENTER",
                "classification": "$INCOME_CLASSIFICATION"}"""
        )
        .exchange()

    private fun editPurchase(id: Any?, value: String) = restTestClient.put()
        .uri("/private/v1/financial/card-purchases/$id")
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            """{"name": "Estorno Loja Exemplo", "value": $value, "costCenter": "$HOME_COST_CENTER",
                "classification": "$EXPENSE_CLASSIFICATION"}"""
        )
        .exchange()

    private fun insertPurchase(value: String, movement: String) {
        dsl.execute(
            """
            INSERT INTO financial.card_purchases (external_id, version, created_on, name, purchased_on, value, id_invoice, id_classification, id_cost_center, id_movement)
            VALUES (gen_random_uuid(), 0, now(), 'Constraint check', current_date, $value, 9101, 9101, 9101, $movement)
            """.trimIndent()
        )
    }

    companion object {
        private const val FIRST_INVOICE = 9101L
        private const val OTHER_INVOICE = 9103L
        private const val HOME_COST_CENTER_ID = 9102L
        private const val HEALTH_COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        private const val MOVEMENT_ID = "1"
    }
}
