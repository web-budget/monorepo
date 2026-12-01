package br.com.webbudget.server.application.controllers.financial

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

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql",
    "/sql/financial/create-launchable-recurring-movements.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportLaunchableRecurringTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should offer the expense recurring of the card first and then the ones without a card`() {

        val id = upload("card-statement.ofx", card = CARD)

        patchLine(id, lines(id)[0], """{"action": "IGNORE"}""").expectStatus().isOk

        val line = lines(id)[1]

        patchLine(id, line, """{"action": "LAUNCH_RECURRING"}""").expectStatus().isOk

        assertThat(candidates(id, line).map { it["name"] })
            .containsExactly("Streaming Exemplo", "antenna rental", "Gym Plan", "Streaming Clone", "Water bill")
    }

    @Test
    fun `should suggest the recurring of the card before the one without a card when both fit the installment`() {

        val id = upload("card-statement.ofx", card = CARD)
        val first = lines(id)[0]

        assertThat(first["action"]).isEqualTo("LAUNCH_RECURRING")
        assertThat(first["link"].asMap()["name"]).isEqualTo("Streaming Exemplo")
    }

    @Test
    fun `should suggest the recurring without a card that fits the value and the next installment`() {

        val content = String(resource("card-statement.ofx"), Charsets.UTF_8)
            .replace("<MEMO>Loja Internacional Exemplo", "<MEMO>Gym Plan - Parcela 2/6")
            .toByteArray()

        val id = upload("card-statement.ofx", card = CARD, content = content)
        val suggested = lines(id)[2]

        assertThat(suggested["action"]).isEqualTo("LAUNCH_RECURRING")
        assertThat(suggested["link"].asMap()["name"]).isEqualTo("Gym Plan")
    }

    @Test
    fun `should leave out the recurring of other cards, the launched, the inactive, the ended and the incomes`() {

        val id = upload("card-statement.ofx", card = CARD)

        patchLine(id, lines(id)[0], """{"action": "IGNORE"}""").expectStatus().isOk

        val line = lines(id)[1]

        patchLine(id, line, """{"action": "LAUNCH_RECURRING"}""").expectStatus().isOk

        assertThat(candidates(id, line).map { it["name"] })
            .doesNotContain("Other card plan", "Gym fee", "Inactive subscription", "Ended plan", "Salary Exemplo")
    }

    @Test
    fun `should launch and pay on the card the recurring without a card and keep it without a card`() {

        val id = upload("card-statement.ofx", card = CARD)
        val all = lines(id)

        patchLine(id, all[1], """{"action": "LAUNCH_RECURRING", "link": {"kind": "RECURRING", "id": "$WATER_BILL"}}""")
            .expectStatus().isOk
        patchLine(id, all[2], """{"action": "LAUNCH_RECURRING", "link": {"kind": "RECURRING", "id": "$ANTENNA_RENTAL"}}""")
            .expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val water = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Water bill")).fetchSingle()
        val antenna = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("antenna rental")).fetchSingle()

        assertThat(water.status).isEqualTo("PAID")
        assertThat(water.value).isEqualByComparingTo("125.50")
        assertThat(antenna.status).isEqualTo("PAID")
        assertThat(antenna.value).isEqualByComparingTo("100.00")

        assertThat(listOf(water, antenna).map { it.idFinancialPeriod }).containsOnly(9101L)

        listOf(water, antenna).forEach { movement ->
            val payment = dsl.selectFrom(PAYMENTS).where(PAYMENTS.ID_MOVEMENT.eq(movement.id)).fetchSingle()

            assertThat(payment.method).isEqualTo("CARD")
            assertThat(payment.idCard).isEqualTo(9101L)
        }

        assertThat(dsl.fetchCount(RECURRING_LAUNCHES, RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.eq(9211L))).isEqualTo(1)
        assertThat(dsl.fetchCount(RECURRING_LAUNCHES, RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.eq(9212L))).isEqualTo(1)
        assertThat(dsl.selectFrom(RECURRING_MOVEMENTS).where(RECURRING_MOVEMENTS.ID.`in`(9211L, 9212L)).fetch().map { it.idCard })
            .containsOnlyNulls()

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Water bill"))).isEqualTo(0)
        assertThat(dsl.fetchCount(RECURRING_LAUNCHES, RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.eq(9211L))).isEqualTo(0)
    }

    companion object {
        private const val WATER_BILL = "c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c11"
        private const val ANTENNA_RENTAL = "c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c12"
    }
}
