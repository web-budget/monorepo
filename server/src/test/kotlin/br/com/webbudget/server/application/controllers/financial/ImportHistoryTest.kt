package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDateTime
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportHistoryTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should learn the key without the order number and the display name, and suggest them in the next import`() {

        val first = upload(
            "first.ofx",
            card = CARD,
            content = statement(
                Entry("1", "2024-11-03", "-45.90", "Delivery Exemplo *8F3K2"),
                Entry("2", "2024-11-04", "-59.90", "Loja Exemplo Centro"),
                Entry("3", "2024-11-09", "59.90", "Estorno Loja Exemplo Centro")
            )
        )

        val draft = lines(first)

        assertThat(draft.map { it["action"] }).containsExactly("CREATE", "IGNORE", "IGNORE")
        assertThat(draft[1]["ignoreReason"].asMap()).isEqualTo(mapOf("code" to "refund-pair", "date" to "2024-11-09"))
        assertThat(draft[2]["ignoreReason"].asMap()).isEqualTo(mapOf("code" to "refund-pair", "date" to "2024-11-04"))
        assertThat(draft[0]["pending"]).isEqualTo(listOf("cost-center", "classification"))
        assertThat(draft[1]["pending"]).isEqualTo(emptyList<String>())

        patchLine(
            first,
            draft[0],
            """{"name": "Lanche Exemplo", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$first/save").exchange().expectStatus().isOk

        val remembered = dsl.selectFrom(IMPORT_NAME_MEMORIES).where(IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("delivery exemplo")).fetchSingle()

        assertThat(remembered.displayName).isEqualTo("Lanche Exemplo")
        assertThat(remembered.idCostCenter).isEqualTo(9102L)
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES, IMPORT_NAME_MEMORIES.NORMALIZED_NAME.like("%loja exemplo centro"))).isEqualTo(0)

        val second = upload(
            "second.ofx",
            card = CARD,
            content = statement(Entry("4", "2024-11-20", "-52.00", "Delivery Exemplo *1A9Z7"))
        )

        val suggested = lines(second).single()

        assertThat(suggested["fromMemory"]).isEqualTo(true)
        assertThat(suggested["name"]).isEqualTo("Lanche Exemplo")
        assertThat(suggested["description"]).isEqualTo("Delivery Exemplo *1A9Z7")
        assertThat(suggested["costCenter"].asMap()["name"]).isEqualTo("Financial test home")
        assertThat(suggested["pending"]).isEqualTo(emptyList<String>())

        restTestClient.post().uri("$IMPORTS_URL/$second/save").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(CARD_PURCHASES, CARD_PURCHASES.NAME.eq("Lanche Exemplo"))).isEqualTo(2)
        assertThat(dsl.selectFrom(IMPORT_NAME_MEMORIES).where(IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("delivery exemplo")).fetchSingle().displayName)
            .isEqualTo("Lanche Exemplo")
    }

    @Test
    fun `should recognize a renamed saved line again by the name of the file`() {

        val first = upload("first.ofx", card = CARD, content = statement(Entry("1", "2024-11-03", "-45.90", "Delivery Exemplo")))

        patchLine(
            first,
            lines(first)[0],
            """{"name": "Lanche Exemplo", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$first/save").exchange().expectStatus().isOk

        val again = upload("again.ofx", card = CARD, content = statement(Entry("9", "2024-11-03", "-45.90", "Delivery Exemplo")))

        assertThat(lines(again).single()["alreadyImported"]).isEqualTo(true)
    }

    @Test
    fun `should not remember the lines that stay ignored as an international fee pair or as a refund pair`() {

        val id = upload(
            "paired.ofx",
            card = CARD,
            content = statement(
                Entry("1", "2024-11-04", "-59.90", "Loja Exemplo Centro"),
                Entry("2", "2024-11-09", "59.90", "Estorno Loja Exemplo Centro"),
                Entry("3", "2024-11-05", "-3.50", "IOF de compra internacional"),
                Entry("4", "2024-11-10", "3.50", "IOF de volta de Loja Exemplo Centro")
            )
        )

        assertThat(lines(id).map { it["action"] }).containsOnly("IGNORE")

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        val remembered = listOf("loja exemplo centro", "estorno loja exemplo centro", "iof de compra internacional", "iof de volta de loja exemplo centro")

        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES, IMPORT_NAME_MEMORIES.NORMALIZED_NAME.`in`(remembered))).isEqualTo(0)
    }

    @Test
    fun `should remember a paired line only when the user took it out of Ignore`() {

        val id = upload(
            "paired.ofx",
            card = CARD,
            content = statement(
                Entry("1", "2024-11-04", "-59.90", "Loja Exemplo Centro"),
                Entry("2", "2024-11-09", "59.90", "Estorno Loja Exemplo Centro")
            )
        )

        val draft = lines(id)

        assertThat(draft.map { it["action"] }).containsExactly("IGNORE", "IGNORE")

        patchLine(
            id,
            draft[0],
            """{"action": "CREATE", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES, IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("loja exemplo centro"))).isEqualTo(1)
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES, IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("estorno loja exemplo centro"))).isEqualTo(0)
    }

    @Test
    fun `should forget the display name when the line goes back to the name of the file`() {

        val first = upload("first.ofx", card = CARD, content = statement(Entry("1", "2024-11-03", "-45.90", "Delivery Exemplo *8F3K2")))

        patchLine(
            first,
            lines(first)[0],
            """{"name": "Lanche Exemplo", "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$first/save").exchange().expectStatus().isOk

        val second = upload("second.ofx", card = CARD, content = statement(Entry("2", "2024-11-20", "-52.00", "Delivery Exemplo *1A9Z7")))

        patchLine(second, lines(second)[0], """{"name": "Delivery Exemplo *1A9Z7"}""").expectStatus().isOk

        restTestClient.post().uri("$IMPORTS_URL/$second/save").exchange().expectStatus().isOk

        assertThat(dsl.selectFrom(IMPORT_NAME_MEMORIES).where(IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("delivery exemplo")).fetchSingle().displayName)
            .isNull()
    }

    @Test
    fun `should use the display name of the memory in the recurring created by the import`() {

        dsl.insertInto(IMPORT_NAME_MEMORIES)
            .set(IMPORT_NAME_MEMORIES.EXTERNAL_ID, UUID.randomUUID())
            .set(IMPORT_NAME_MEMORIES.VERSION, 0)
            .set(IMPORT_NAME_MEMORIES.CREATED_ON, LocalDateTime.now())
            .set(IMPORT_NAME_MEMORIES.TARGET, "CARD")
            .set(IMPORT_NAME_MEMORIES.NORMALIZED_NAME, "assinatura exemplo")
            .set(IMPORT_NAME_MEMORIES.ACTION, "CREATE_RECURRING")
            .set(IMPORT_NAME_MEMORIES.ID_COST_CENTER, 9102L)
            .set(IMPORT_NAME_MEMORIES.ID_CLASSIFICATION, 9101L)
            .set(IMPORT_NAME_MEMORIES.DISPLAY_NAME, "Assinatura Digital Exemplo")
            .execute()

        val id = upload("card.ofx", card = CARD, content = statement(Entry("1", "2024-11-03", "-30.00", "Assinatura Exemplo *55 - Parcela 2/4")))

        val line = lines(id).single()

        assertThat(line["action"]).isEqualTo("CREATE_RECURRING")
        assertThat(line["name"]).isEqualTo("Assinatura Digital Exemplo")
        assertThat(line["fromMemory"]).isEqualTo(true)

        restTestClient.post().uri("$IMPORTS_URL/$id/save").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS, RECURRING_MOVEMENTS.NAME.eq("Assinatura Digital Exemplo"))).isEqualTo(1)
        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Assinatura Digital Exemplo 2/4"))).isEqualTo(1)
    }

    private class Entry(val fitId: String, val date: String, val amount: String, val memo: String)

    private fun statement(vararg entries: Entry): ByteArray {

        val transactions = entries.joinToString("\n") { entry ->
            """
            |<STMTTRN>
            |<TRNTYPE>${if (entry.amount.startsWith("-")) "DEBIT" else "CREDIT"}
            |<DTPOSTED>${entry.date.replace("-", "")}000000[-3:BRT]
            |<TRNAMT>${entry.amount}
            |<FITID>history-${entry.fitId}
            |<MEMO>${entry.memo}
            |</STMTTRN>
            """.trimMargin()
        }

        return """
            |OFXHEADER:100
            |DATA:OFXSGML
            |VERSION:102
            |SECURITY:NONE
            |ENCODING:UTF-8
            |CHARSET:NONE
            |COMPRESSION:NONE
            |OLDFILEUID:NONE
            |NEWFILEUID:NONE
            |
            |<OFX>
            |<CREDITCARDMSGSRSV1>
            |<CCSTMTTRNRS>
            |<TRNUID>1
            |<STATUS><CODE>0<SEVERITY>INFO</STATUS>
            |<CCSTMTRS>
            |<CURDEF>BRL
            |<BANKTRANLIST>
            |<DTSTART>20241101000000[-3:BRT]
            |<DTEND>20241130000000[-3:BRT]
            |$transactions
            |</BANKTRANLIST>
            |<LEDGERBAL>
            |<BALAMT>-100.00
            |<DTASOF>20241130000000[-3:BRT]
            |</LEDGERBAL>
            |</CCSTMTRS>
            |</CCSTMTTRNRS>
            |</CREDITCARDMSGSRSV1>
            |</OFX>
            """.trimMargin().toByteArray()
    }
}
