package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_LAUNCHES
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql",
    "/sql/financial/create-open-ended-recurring-movements.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class OpenEndedRecurringImportTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should create an open-ended recurring from a line without installments, save and undo it`() {

        val id = upload("card-statement.ofx", card = CARD, content = yearOf(2024))
        val line = lines(id)[2]

        patchLine(id, line, """{"action": "CREATE_RECURRING"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.pending.length()").isEqualTo(2)

        patchLine(id, line, """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.pending.length()").isEqualTo(0)
            .jsonPath("$.installment").doesNotExist()
            .jsonPath("$.installments").doesNotExist()

        restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.totals.pending").isEqualTo(0)

        restTestClient.get().uri("$IMPORTS_URL/$id/lines?pending=true").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(0)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.result.recurring").isEqualTo(2)

        val saved = dsl.selectFrom(IMPORT_LINES).where(IMPORT_LINES.EXTERNAL_ID.eq(UUID.fromString(line["id"] as String))).fetchSingle()
        val recurring = dsl.selectFrom(RECURRING_MOVEMENTS).where(RECURRING_MOVEMENTS.ID.eq(saved.idCreatedRecurring)).fetchSingle()

        assertThat(recurring.installments).isNull()
        assertThat(recurring.firstInstallment).isEqualTo(1)
        assertThat(recurring.idCard).isEqualTo(9101L)
        assertThat(recurring.autoLaunch).isTrue()
        assertThat(saved.installment).isNull()
        assertThat(saved.installments).isNull()

        val launched = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(saved.idCreatedMovement)).fetchSingle()

        assertThat(launched.name).isEqualTo("Loja Internacional Exemplo")
        assertThat(launched.status).isEqualTo("PAID")
        assertThat(launched.value).isEqualByComparingTo("100.00")
        assertThat(launched.idFinancialPeriod).isEqualTo(9101L)
        assertThat(dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(launched.id)).fetchSingle().idCard).isEqualTo(9101L)
        assertThat(dsl.fetchCount(RECURRING_LAUNCHES, RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.eq(recurring.id))).isEqualTo(1)

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS, RECURRING_MOVEMENTS.ID.eq(recurring.id))).isEqualTo(0)
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.ID.eq(launched.id))).isEqualTo(0)
    }

    @Test
    fun `should clear the installments of a line when it is turned into an open-ended recurring`() {

        val id = upload("card-statement.ofx", card = CARD, content = yearOf(2024))
        val line = lines(id)[2]

        patchLine(id, line, """{"action": "CREATE_RECURRING", "installment": 2, "installments": 4}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.installments").isEqualTo(4)

        patchLine(id, line, """{"openEnded": true}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.installment").doesNotExist()
            .jsonPath("$.installments").doesNotExist()

        patchLine(id, line, """{"name": "Renamed"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.installments").doesNotExist()
    }

    @Test
    fun `should suggest linking the line to the open movement already launched by the open-ended recurring`() {

        val content = String(yearOf(2024), Charsets.UTF_8)
            .replace("<MEMO>Loja Internacional Exemplo", "<MEMO>Magazine")
            .replace("<TRNAMT>-100.00", "<TRNAMT>-30.00")
            .toByteArray()

        val id = upload("card-statement.ofx", card = CARD, content = content)
        val suggested = lines(id)[2]

        assertThat(suggested["action"]).isEqualTo("LINK")
        assertThat(suggested["link"].asMap()["name"]).isEqualTo("Magazine")
    }

    @Test
    fun `should suggest launching the open-ended recurring of the card with the same value and name`() {

        val id = upload("card-statement.ofx", card = CARD, content = yearOf(2024))
        val all = lines(id)

        assertThat(all[2]["action"]).isEqualTo("LAUNCH_RECURRING")
        assertThat(all[2]["link"].asMap()["name"]).isEqualTo("Loja Internacional Exemplo")
        assertThat(all[1]["action"]).isNotEqualTo("LAUNCH_RECURRING")
    }

    private fun yearOf(year: Int): ByteArray =
        String(resource("card-statement.ofx"), Charsets.UTF_8).replace("2026", year.toString()).toByteArray()
}
