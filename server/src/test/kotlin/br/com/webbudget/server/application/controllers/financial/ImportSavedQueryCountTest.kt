package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.domain.entities.financial.CardPurchase
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.RecurringMovement
import br.com.webbudget.server.domain.services.financial.CardPurchaseService
import br.com.webbudget.server.domain.services.financial.MovementService
import br.com.webbudget.server.domain.services.financial.RecurringMovementService
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDate
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportSavedQueryCountTest : ImportTestSupport() {

    @Autowired
    private lateinit var references: MovementReferenceRepository

    @Autowired
    private lateinit var dsl: DSLContext

    @Autowired
    private lateinit var cardPurchaseService: CardPurchaseService

    @Autowired
    private lateinit var movementService: MovementService

    @Autowired
    private lateinit var recurringMovementService: RecurringMovementService

    @Test
    fun `should open a saved card import with the same number of queries whatever the number of lines`() {

        val small = savedCardImport(1..10)
        val large = savedCardImport(101..200)

        assertThat(statementsToOpen(large)).isEqualTo(statementsToOpen(small))
    }

    @Test
    fun `should open a saved wallet import with the same number of queries whatever the number of lines`() {

        val small = savedWalletImport(1..10)
        val large = savedWalletImport(101..200)

        assertThat(statementsToOpen(large)).isEqualTo(statementsToOpen(small))
    }

    @Test
    fun `should process and save 100 card lines with at most 20 queries more than 10`() {

        val (smallProcessing, smallSaving) = statementsToImport(1..10)
        val (largeProcessing, largeSaving) = statementsToImport(101..200)

        assertThat(largeProcessing).isLessThanOrEqualTo(smallProcessing + 20)
        assertThat(largeSaving).isLessThanOrEqualTo(smallSaving + 20)

        val lines = IMPORT_LINES
        val purchases = CARD_PURCHASES
        val saved = dsl.select(lines.NAME, lines.VALUE, purchases.NAME, purchases.VALUE)
            .from(lines)
            .join(purchases).on(purchases.ID.eq(lines.ID_CREATED_PURCHASE))
            .fetch()

        assertThat(saved).hasSize(110)
        assertThat(saved).allSatisfy { record ->
            assertThat(record.value3()).isEqualTo(record.value1())
            assertThat(record.value4()).isEqualByComparingTo(record.value2()!!.abs())
        }
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES)).isEqualTo(110)
    }

    @Test
    fun `should undo a card import of new purchases with the same number of queries whatever the number of lines`() {

        val small = savedCardImportOfNewPurchases(1..10)
        val large = savedCardImportOfNewPurchases(101..200)

        assertThat(statementsToUndo(large)).isEqualTo(statementsToUndo(small))
    }

    private fun statementsToImport(indexes: IntRange): Pair<Int, Int> {

        val content = statement(*entries(indexes) { index -> "Loja ${letters(index)}" })

        queryCounter.reset()

        val id = upload("card.ofx", card = CARD, content = content)

        val processing = queryCounter.total()

        linesByIndex(id, indexes).forEach { (_, line) -> patchLine(id, line, create()).expectStatus().isOk }

        queryCounter.reset()

        save(id)

        return processing to queryCounter.total()
    }

    private fun letters(index: Int): String = index.toString().map { digit -> 'a' + digit.digitToInt() }.joinToString("")

    private fun statementsToOpen(id: String): Int {

        queryCounter.reset()

        restTestClient.get().uri("$IMPORTS_URL/$id").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("SAVED")
            .jsonPath("$.undoBlockers.length()").isEqualTo(0)

        return queryCounter.total()
    }

    private fun statementsToUndo(id: String): Int {

        queryCounter.reset()

        restTestClient.post().uri("$IMPORTS_URL/$id/undo").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("UNDONE")

        return queryCounter.total()
    }

    private fun savedCardImport(indexes: IntRange): String {

        val id = upload("card.ofx", card = CARD, content = statement(*entries(indexes)))

        linesByIndex(id, indexes).forEach { (index, line) ->
            val body = when (index % 5) {
                0 -> create()
                1 -> link("PURCHASE", purchase(index))
                2 -> link("MOVEMENT", movement(index))
                3 -> """{"action": "LAUNCH_RECURRING", "link": {"kind": "RECURRING", "id": "${recurring(index)}"}}"""
                else -> """{"action": "CREATE_RECURRING", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION", "openEnded": true}"""
            }
            patchLine(id, line, body).expectStatus().isOk
        }

        return save(id)
    }

    private fun savedCardImportOfNewPurchases(indexes: IntRange): String {

        val id = upload("card.ofx", card = CARD, content = statement(*entries(indexes)))

        linesByIndex(id, indexes).forEach { (_, line) -> patchLine(id, line, create()).expectStatus().isOk }

        return save(id)
    }

    private fun savedWalletImport(indexes: IntRange): String {

        val id = upload("account.ofx", wallet = WALLET, content = accountStatement(*entries(indexes)))

        linesByIndex(id, indexes).forEach { (index, line) ->
            val body = when (index % 3) {
                0 -> create()
                1 -> link("MOVEMENT", movement(index))
                else -> """{"action": "TRANSFER", "wallet": "$OTHER_WALLET"}"""
            }
            patchLine(id, line, body).expectStatus().isOk
        }

        return save(id)
    }

    private fun save(id: String): String {

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange()
            .expectStatus().isOk

        return id
    }

    private fun entries(indexes: IntRange, memo: (Int) -> String = { "Lancamento Exemplo $it" }): Array<Entry> = indexes
        .map { index -> Entry("count-$index", "2024-11-%02d".format(index % 28 + 1), "-${1000 + index}.00", memo(index)) }
        .toTypedArray()

    private fun linesByIndex(id: String, indexes: IntRange): List<Pair<Int, Map<String, Any?>>> {

        var content: List<Map<String, Any?>> = emptyList()

        restTestClient.get().uri("$IMPORTS_URL/$id/lines?size=200").exchange()
            .expectStatus().isOk
            .expectBody(Map::class.java)
            .value { body ->
                @Suppress("UNCHECKED_CAST")
                content = body!!["content"] as List<Map<String, Any?>>
            }

        assertThat(content).hasSize(indexes.count())

        return indexes.toList().zip(content)
    }

    private fun create() = """{"action": "CREATE", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""

    private fun link(kind: String, id: UUID) = """{"action": "LINK", "link": {"kind": "$kind", "id": "$id"}}"""

    private fun purchase(index: Int): UUID = cardPurchaseService.create(
        CardPurchase(
            name = "Compra Anotada $index",
            purchasedOn = LocalDate.of(2024, 12, 5),
            value = (1000 + index).toBigDecimal(),
            classification = classification(),
            costCenter = costCenter(),
            card = card(),
            financialPeriod = period()
        )
    )

    private fun movement(index: Int): UUID = movementService.create(
        Movement(
            name = "Conta Exemplo $index",
            type = Movement.Type.EXPENSE,
            value = (1000 + index).toBigDecimal(),
            dueDate = LocalDate.of(2024, 12, 10),
            classification = classification(),
            costCenter = costCenter(),
            financialPeriod = period()
        )
    )

    private fun recurring(index: Int): UUID {

        val recurring = RecurringMovement(
            name = "Assinatura Exemplo $index",
            type = Movement.Type.EXPENSE,
            valueKind = RecurringMovement.ValueKind.FIXED,
            value = (1000 + index).toBigDecimal(),
            installments = null,
            firstInstallment = 1,
            autoLaunch = false,
            active = true,
            classification = classification(),
            costCenter = costCenter(),
            card = card()
        )

        recurringMovementService.create(recurring)

        return recurring.externalId!!
    }

    private fun costCenter() = references.findCostCenter(UUID.fromString(HOME_COST_CENTER))!!

    private fun classification() = references.findClassification(UUID.fromString(EXPENSE_CLASSIFICATION))!!

    private fun period() = references.findFinancialPeriod(UUID.fromString(OPEN_PERIOD))!!

    private fun card() = references.findCard(UUID.fromString(CARD))!!
}
