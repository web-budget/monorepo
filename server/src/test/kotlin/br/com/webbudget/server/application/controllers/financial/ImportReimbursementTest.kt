package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportReimbursementTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should record, replace and remove the reimbursement of a card draft`() {

        val id = draft()

        view(id)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.reimbursement").isEmpty
            .jsonPath("$.reimbursementDefaults.name").isEqualTo("Reembolso da fatura Financial test card, dezembro")
            .jsonPath("$.reimbursementDefaults.costCenter").isEmpty
            .jsonPath("$.reimbursementDefaults.classification").isEmpty

        putReimbursement(id, value = "120.00")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.reimbursement.name").isEqualTo("Reembolso exemplo")
            .jsonPath("$.reimbursement.value").isEqualTo(120.0)
            .jsonPath("$.reimbursement.costCenter.id").isEqualTo(HOME_COST_CENTER)
            .jsonPath("$.reimbursement.classification.id").isEqualTo(INCOME_CLASSIFICATION)
            .jsonPath("$.reimbursement.movement").isEmpty
            .jsonPath("$.reimbursement.state").isEmpty
            .jsonPath("$.totals.pending").isEqualTo(0)

        putReimbursement(id, name = "Outro nome", value = "425.50")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.reimbursement.name").isEqualTo("Outro nome")
            .jsonPath("$.reimbursement.value").isEqualTo(425.5)

        val stored = dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle()

        assertThat(stored.reimbursementName).isEqualTo("Outro nome")
        assertThat(stored.reimbursementValue).isEqualByComparingTo("425.50")
        assertThat(stored.idReimbursementCostCenter).isEqualTo(9102L)
        assertThat(stored.idReimbursementClassification).isEqualTo(9102L)
        assertThat(stored.idReimbursementMovement).isNull()

        view(id).expectBody().jsonPath("$.reimbursement.name").isEqualTo("Outro nome")

        restTestClient.delete().uri("$IMPORTS_URL/$id/reimbursement").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.reimbursement").isEmpty
            .jsonPath("$.reimbursementDefaults.name").isNotEmpty

        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().reimbursementName).isNull()
    }

    @Test
    fun `should refuse the reimbursement of a wallet import or of an import that is not a draft`() {

        val wallet = upload("account-statement.ofx", wallet = WALLET)

        putReimbursement(wallet).isUnprocessable("import-reimbursement-not-allowed")
        restTestClient.delete().uri("$IMPORTS_URL/$wallet/reimbursement").exchange().isUnprocessable("import-reimbursement-not-allowed")

        view(wallet)
            .expectBody()
            .jsonPath("$.reimbursement").isEmpty
            .jsonPath("$.reimbursementDefaults").isEmpty

        putReimbursement(FAILED_IMPORT).isUnprocessable("import-not-editable")
        restTestClient.delete().uri("$IMPORTS_URL/$FAILED_IMPORT/reimbursement").exchange().isUnprocessable("import-not-editable")

        val id = draft()

        putReimbursement(id, value = "100.00").expectStatus().isOk
        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        putReimbursement(id).isUnprocessable("import-not-editable")
        restTestClient.delete().uri("$IMPORTS_URL/$id/reimbursement").exchange().isUnprocessable("import-not-editable")

        putReimbursement(UUID.randomUUID().toString()).isNotFound()
        restTestClient.delete().uri("$IMPORTS_URL/${UUID.randomUUID()}/reimbursement").exchange().isNotFound()
    }

    @Test
    fun `should refuse a reimbursement with an invalid value, classification or cost center`() {

        val id = draft()

        putReimbursement(id, value = "0.00").isFieldValidationFailure()
        putReimbursement(id, value = "-5.00").isFieldValidationFailure()
        putReimbursement(id, name = " ").isFieldValidationFailure()
        putReimbursement(id, name = "x".repeat(151)).isFieldValidationFailure()

        putReimbursement(id, value = "425.51")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("import-reimbursement-exceeds-invoice")
            .jsonPath("$.parameters.value").isEqualTo(425.51)
            .jsonPath("$.parameters.invoiceAfterSave").isEqualTo(425.5)

        putReimbursement(id, classification = EXPENSE_CLASSIFICATION).isBadRequest("classification-type-mismatch")
        putReimbursement(id, costCenter = INACTIVE_COST_CENTER).isBadRequest("inactive-cost-center")
        putReimbursement(id, costCenter = UUID.randomUUID().toString()).isNotFound()
        putReimbursement(id, classification = UUID.randomUUID().toString()).isNotFound()

        dsl.update(CLASSIFICATIONS).set(CLASSIFICATIONS.ACTIVE, false).where(CLASSIFICATIONS.ID.eq(9102L)).execute()

        putReimbursement(id).isBadRequest("inactive-classification")

        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().reimbursementName).isNull()
    }

    @Test
    fun `should fill the defaults from the last saved reimbursement of the card and blank the inactive ones`() {

        val first = draft()

        putReimbursement(first, name = "Reembolso anterior", value = "100.00").expectStatus().isOk
        restTestClient.post().uri("$IMPORTS_URL/$first/save").exchange().expectStatus().isOk

        dsl.update(INVOICES).set(INVOICES.STATUS, "OPEN").where(INVOICES.ID.eq(9102L)).execute()

        val second = draft(period = OTHER_OPEN_PERIOD, fitId = "2", amount = "-250.00")

        view(second)
            .expectBody()
            .jsonPath("$.reimbursementDefaults.name").isEqualTo("Reembolso anterior")
            .jsonPath("$.reimbursementDefaults.costCenter.id").isEqualTo(HOME_COST_CENTER)
            .jsonPath("$.reimbursementDefaults.classification.id").isEqualTo(INCOME_CLASSIFICATION)

        dsl.update(COST_CENTERS).set(COST_CENTERS.ACTIVE, false).where(COST_CENTERS.ID.eq(9102L)).execute()

        view(second)
            .expectBody()
            .jsonPath("$.reimbursementDefaults.name").isEqualTo("Reembolso anterior")
            .jsonPath("$.reimbursementDefaults.costCenter").isEmpty
            .jsonPath("$.reimbursementDefaults.classification.id").isEqualTo(INCOME_CLASSIFICATION)

        dsl.update(COST_CENTERS).set(COST_CENTERS.ACTIVE, true).where(COST_CENTERS.ID.eq(9102L)).execute()
        dsl.update(CLASSIFICATIONS).set(CLASSIFICATIONS.ACTIVE, false).where(CLASSIFICATIONS.ID.eq(9102L)).execute()

        view(second)
            .expectBody()
            .jsonPath("$.reimbursementDefaults.costCenter.id").isEqualTo(HOME_COST_CENTER)
            .jsonPath("$.reimbursementDefaults.classification").isEmpty
    }

    @Test
    fun `should create the open income when saving and show it on the movements`() {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk

        val saved = save(id)

        assertThat(saved["status"]).isEqualTo("SAVED")

        val reimbursement = saved["reimbursement"].asMap()
        val movementId = reimbursement["movement"].asMap()["id"] as String

        assertThat(reimbursement["state"]).isEqualTo("OPEN")
        assertThat(reimbursement["movement"].asMap()["status"]).isEqualTo("OPEN")

        val movement = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(movementId))).fetchSingle()

        assertThat(movement.name).isEqualTo("Reembolso exemplo")
        assertThat(movement.type).isEqualTo("INCOME")
        assertThat(movement.status).isEqualTo("OPEN")
        assertThat(movement.value).isEqualByComparingTo("120.00")
        assertThat(movement.dueDate).isEqualTo(LocalDate.of(2025, 1, 10))
        assertThat(movement.idFinancialPeriod).isEqualTo(9101L)
        assertThat(movement.idCostCenter).isEqualTo(9102L)
        assertThat(movement.idClassification).isEqualTo(9102L)
        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().idReimbursementMovement).isEqualTo(movement.id)

        restTestClient.get().uri("$MOVEMENTS_URL/$movementId").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.importReimbursement.id").isEqualTo(id)
            .jsonPath("$.importReimbursement.fileName").isEqualTo("card-draft.ofx")

        restTestClient.get().uri("$MOVEMENTS_URL?size=50").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[?(@.id=='$movementId')].importReimbursement.id").isEqualTo(id)

        restTestClient.get().uri("$MOVEMENTS_URL/$GYM_MOVEMENT").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.importReimbursement").isEmpty

        view(id).expectBody().jsonPath("$.reimbursement.state").isEqualTo("OPEN")
    }

    @Test
    fun `should create nothing when the draft has no reimbursement`() {

        val id = draft()
        val before = dsl.fetchCount(MOVEMENTS)

        val saved = save(id)

        assertThat(saved["reimbursement"]).isNull()
        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(before)
    }

    @Test
    fun `should refuse to save when the reimbursement exceeds the invoice or its references became inactive`() {

        val id = draft()

        putReimbursement(id, value = "425.50", costCenter = HEALTH_COST_CENTER).expectStatus().isOk

        patchLine(id, lines(id)[0], """{"action": "IGNORE"}""").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("import-reimbursement-exceeds-invoice")
            .jsonPath("$.parameters.value").isEqualTo(425.5)
            .jsonPath("$.parameters.invoiceAfterSave").isEqualTo(125.5)

        patchLine(id, lines(id)[0], """{"action": "CREATE"}""").expectStatus().isOk

        dsl.update(COST_CENTERS).set(COST_CENTERS.ACTIVE, false).where(COST_CENTERS.ID.eq(9101L)).execute()

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().isBadRequest("inactive-cost-center")

        dsl.update(COST_CENTERS).set(COST_CENTERS.ACTIVE, true).where(COST_CENTERS.ID.eq(9101L)).execute()
        dsl.update(CLASSIFICATIONS).set(CLASSIFICATIONS.ACTIVE, false).where(CLASSIFICATIONS.ID.eq(9102L)).execute()

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().isBadRequest("inactive-classification")

        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().status).isEqualTo("READY")
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Reembolso exemplo"))).isZero()
    }

    @Test
    fun `should delete the open reimbursement when undoing the import`() {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk
        save(id)

        val undone = undo(id)

        assertThat(undone["status"]).isEqualTo("UNDONE")
        assertThat(undone["reimbursement"].asMap()["state"]).isEqualTo("DELETED")
        assertThat(undone["reimbursement"].asMap()["movement"]).isNull()
        assertThat(undone["reimbursement"].asMap()["name"]).isEqualTo("Reembolso exemplo")
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Reembolso exemplo"))).isZero()
        assertThat(dsl.selectFrom(IMPORTS).where(IMPORTS.EXTERNAL_ID.eq(UUID.fromString(id))).fetchSingle().idReimbursementMovement).isNull()
    }

    @Test
    fun `should block the undo while the reimbursement is received and release it when the payment is undone`() {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk

        val movementId = save(id)["reimbursement"].asMap()["movement"].asMap()["id"] as String

        pay(movementId).expectStatus().isOk

        val shown = get(id)

        assertThat(shown["reimbursement"].asMap()["state"]).isEqualTo("PAID")

        val blockers = shown["undoBlockers"].asList().map { it.asMap() }

        assertThat(blockers.map { it["reason"] }).containsExactly("reimbursement-received")
        assertThat(blockers[0]["name"]).isEqualTo("Reembolso exemplo")
        assertThat(blockers[0]["value"]).isEqualTo(120.0)

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange()
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.error").isEqualTo("import-undo-blocked")
            .jsonPath("$.parameters.blockers[0].reason").isEqualTo("reimbursement-received")

        restTestClient.patch().uri("$MOVEMENTS_URL/$movementId/undo-payment").exchange().expectStatus().isOk

        assertThat(undo(id)["status"]).isEqualTo("UNDONE")
    }

    @Test
    fun `should let the undo go on when the reimbursement was deleted on the movements`() {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk

        val movementId = save(id)["reimbursement"].asMap()["movement"].asMap()["id"] as String

        restTestClient.delete().uri("$MOVEMENTS_URL/$movementId").exchange().expectStatus().isOk

        val shown = get(id)

        assertThat(shown["reimbursement"].asMap()["state"]).isEqualTo("DELETED")
        assertThat(shown["reimbursement"].asMap()["movement"]).isNull()
        assertThat(shown["undoBlockers"]).isEqualTo(emptyList<Any>())

        val undone = undo(id)

        assertThat(undone["status"]).isEqualTo("UNDONE")
        assertThat(undone["reimbursement"].asMap()["state"]).isEqualTo("DELETED")
    }

    @Test
    fun `should lock the generated income against editing and moving and keep it payable and deletable`() {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk

        val movementId = save(id)["reimbursement"].asMap()["movement"].asMap()["id"] as String

        restTestClient.put()
            .uri("$MOVEMENTS_URL/$movementId")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """
                {"name": "Renamed", "value": 130.00, "financialPeriod": "$OPEN_PERIOD",
                 "classification": "$INCOME_CLASSIFICATION", "costCenter": "$HOME_COST_CENTER"}
                """.trimIndent()
            )
            .exchange()
            .isConflict("movement-is-import-reimbursement")

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$movementId/move")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"financialPeriod": "$OTHER_OPEN_PERIOD"}""")
            .exchange()
            .isConflict("movement-is-import-reimbursement")

        pay(movementId).expectStatus().isOk

        restTestClient.put()
            .uri("$MOVEMENTS_URL/$movementId")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """
                {"name": "Renamed", "value": 130.00, "financialPeriod": "$OPEN_PERIOD",
                 "classification": "$INCOME_CLASSIFICATION", "costCenter": "$HOME_COST_CENTER"}
                """.trimIndent()
            )
            .exchange()
            .isConflict("movement-is-import-reimbursement")

        restTestClient.patch().uri("$MOVEMENTS_URL/$movementId/undo-payment").exchange().expectStatus().isOk
        restTestClient.delete().uri("$MOVEMENTS_URL/$movementId").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Reembolso exemplo"))).isZero()
    }

    @Test
    fun `should offer the open reimbursement only for a credit of the same value and never suggest it`() {

        val movementId = savedReimbursement()

        val walletId = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(
                Entry("1", "2024-12-12", "120.00", "Pix Amigo Exemplo"),
                Entry("2", "2024-12-13", "130.00", "Pix Colega Exemplo"),
                Entry("3", "2024-12-14", "-120.00", "Compra Exemplo")
            )
        )

        val statement = lines(walletId)

        assertThat(statement.map { it["action"] }).containsOnly("CREATE")
        assertThat(statement.map { it["link"] }).containsOnly(null)

        assertThat(candidates(walletId, statement[0], "action" to "LINK").map { it["id"] }).contains(movementId)
        assertThat(candidates(walletId, statement[1], "action" to "LINK").map { it["id"] }).doesNotContain(movementId)
        assertThat(candidates(walletId, statement[2], "action" to "LINK").map { it["id"] }).doesNotContain(movementId)
    }

    @Test
    fun `should refuse to link the reimbursement to a credit of another value`() {

        val movementId = savedReimbursement()

        val walletId = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(Entry("1", "2024-12-13", "130.00", "Pix Colega Exemplo"))
        )

        val credit = lines(walletId)[0]

        patchLine(walletId, credit, """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "$movementId"}}""")
            .isBadRequest("import-reimbursement-value-mismatch")

        patchLine(walletId, credit, """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "${UUID.randomUUID()}"}}""")
            .isBadRequest("import-link-not-available")

        assertThat(lines(walletId)[0]["link"]).isNull()
    }

    @Test
    fun `should receive the reimbursement without editing it and open it again when the statement is undone`() {

        val cardImportId = draft()

        putReimbursement(cardImportId, value = "120.00").expectStatus().isOk

        val movementId = save(cardImportId)["reimbursement"].asMap()["movement"].asMap()["id"] as String

        val walletId = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(Entry("1", "2024-12-12", "120.00", "Pix Amigo Exemplo"))
        )

        linkTo(walletId, movementId)

        restTestClient.post().uri("$IMPORTS_URL/$walletId/save").exchange().expectStatus().isOk

        val received = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(movementId))).fetchSingle()

        assertThat(received.status).isEqualTo("PAID")
        assertThat(received.name).isEqualTo("Reembolso exemplo")
        assertThat(received.value).isEqualByComparingTo("120.00")
        assertThat(received.idFinancialPeriod).isEqualTo(9101L)
        assertThat(received.dueDate).isEqualTo(LocalDate.of(2025, 1, 10))
        assertThat(get(cardImportId)["reimbursement"].asMap()["state"]).isEqualTo("PAID")

        restTestClient.post().uri("$IMPORTS_URL/$walletId/undo").exchange().expectStatus().isOk

        val reopened = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(movementId))).fetchSingle()

        assertThat(reopened.status).isEqualTo("OPEN")
        assertThat(reopened.value).isEqualByComparingTo("120.00")
        assertThat(get(cardImportId)["reimbursement"].asMap()["state"]).isEqualTo("OPEN")
    }

    @Test
    fun `should refuse to save a statement whose linked reimbursement no longer has the value of the credit`() {

        val movementId = savedReimbursement()

        val walletId = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(Entry("1", "2024-12-12", "120.00", "Pix Amigo Exemplo"))
        )

        linkTo(walletId, movementId)

        dsl.update(MOVEMENTS).set(MOVEMENTS.VALUE, BigDecimal("130.00")).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(movementId))).execute()

        restTestClient.post().uri("$IMPORTS_URL/$walletId/save").exchange().isBadRequest("import-reimbursement-value-mismatch")

        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(movementId))).fetchSingle().status).isEqualTo("OPEN")
    }

    @Test
    fun `should answer unavailable when the reimbursement of the same value is already linked to another line`() {

        val movementId = savedReimbursement()

        val walletId = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(
                Entry("1", "2024-12-12", "120.00", "Pix Amigo Exemplo"),
                Entry("2", "2024-12-13", "120.00", "Pix Colega Exemplo")
            )
        )

        val statement = lines(walletId)

        linkTo(walletId, movementId)

        patchLine(walletId, statement[1], """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "$movementId"}}""")
            .isBadRequest("import-link-not-available")
    }

    private fun linkTo(walletId: String, movementId: String) {
        patchLine(walletId, lines(walletId)[0], """{"action": "LINK", "link": {"kind": "MOVEMENT", "id": "$movementId"}}""")
            .expectStatus().isOk
    }

    private fun savedReimbursement(): String {

        val id = draft()

        putReimbursement(id, value = "120.00").expectStatus().isOk

        return save(id)["reimbursement"].asMap()["movement"].asMap()["id"] as String
    }

    private fun draft(period: String = OPEN_PERIOD, fitId: String = "1", amount: String = "-300.00"): String {

        val id = upload(
            "card-draft.ofx",
            card = CARD,
            period = period,
            content = statement(Entry(fitId, "2024-11-03", amount, "Padaria Exemplo"))
        )

        patchLine(id, lines(id)[0], """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk

        return id
    }

    private fun putReimbursement(
        id: String,
        name: String = "Reembolso exemplo",
        value: String = "100.00",
        costCenter: String = HOME_COST_CENTER,
        classification: String = INCOME_CLASSIFICATION
    ) = restTestClient.put()
        .uri("$IMPORTS_URL/$id/reimbursement")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"name": "$name", "value": $value, "costCenter": "$costCenter", "classification": "$classification"}""")
        .exchange()

    private fun view(id: String) = restTestClient.get().uri("$IMPORTS_URL/$id").exchange()

    private fun get(id: String): Map<String, Any?> = bodyOf(view(id))

    private fun save(id: String): Map<String, Any?> = bodyOf(restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange())

    private fun undo(id: String): Map<String, Any?> = bodyOf(restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange())

    private fun pay(movementId: String) = restTestClient.patch()
        .uri("$MOVEMENTS_URL/$movementId/pay")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"wallet": "$WALLET", "paidOn": "2024-12-15"}""")
        .exchange()

    private fun bodyOf(response: ResponseSpec): Map<String, Any?> {

        var body: Map<String, Any?> = emptyMap()

        response.expectStatus().isOk
            .expectBody(Map::class.java)
            .value { value -> body = value.asMap() }

        return body
    }

    private fun ResponseSpec.isUnprocessable(error: String) {
        expectStatus().isEqualTo(422).expectBody().jsonPath("$.error").isEqualTo(error)
    }

    private fun ResponseSpec.isFieldValidationFailure() {
        isUnprocessable("field-validation-failed")
    }

    @Suppress("UNCHECKED_CAST")
    private fun Any?.asList(): List<Any?> = this as List<Any?>

    companion object {
        private const val MOVEMENTS_URL = "/private/v1/financial/movements"
        private const val HEALTH_COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
    }
}
