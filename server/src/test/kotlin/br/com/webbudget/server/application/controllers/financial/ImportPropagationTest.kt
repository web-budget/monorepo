package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDateTime
import java.util.UUID

private const val HEALTH_COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportPropagationTest : ImportTestSupport() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should fill the other empty lines of the same establishment and tell how many changed`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(5))

        val draft = lines(id)

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.propagatedLines").isEqualTo(4)
            .jsonPath("$.id").isEqualTo(draft[0]["id"] as String)
            .jsonPath("$.costCenter.name").isEqualTo("Financial test home")

        lines(id).drop(1).forEach { line ->
            assertThat(line["costCenter"].asMap()["name"]).isEqualTo("Financial test home")
            assertThat(line["classification"].asMap()["name"]).isEqualTo("Financial test gym")
            assertThat(line["fromMemory"]).isEqualTo(false)
            assertThat(line["pending"]).isEqualTo(emptyList<String>())
        }
    }

    @Test
    fun `should propagate only the fields that changed and not the ones sent again`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(3))

        val draft = lines(id)

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(0)

        patchLine(id, draft[1], """{"costCenter": "$HEALTH_COST_CENTER"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(0)

        assertThat(lines(id)[2]["costCenter"].asMap()["name"]).isEqualTo("Financial test home")
    }

    @Test
    fun `should rename the other lines that still carry the name of the file`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(3))

        val draft = lines(id)

        patchLine(id, draft[0], """{"name": "Lanche Exemplo"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        assertThat(lines(id).map { it["name"] }).containsOnly("Lanche Exemplo")
        assertThat(lines(id).map { it["description"] }).doesNotHaveDuplicates()
    }

    @Test
    fun `should not rename a line whose name the user already changed`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(3))

        val draft = lines(id)

        patchLine(id, draft[1], """{"name": "Mercado Exemplo"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        patchLine(id, draft[0], """{"name": "Lanche Exemplo"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(0)

        assertThat(lines(id).map { it["name"] }).containsExactly("Lanche Exemplo", "Mercado Exemplo", "Mercado Exemplo")
    }

    @Test
    fun `should rename the lines that carry the display name of the memory`() {

        rememberEstablishment(displayName = "Lanche Exemplo")

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(3))

        val draft = lines(id)

        assertThat(draft.map { it["name"] }).containsOnly("Lanche Exemplo")

        patchLine(id, draft[0], """{"name": "Mercado Exemplo"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        assertThat(lines(id).map { it["name"] }).containsOnly("Mercado Exemplo")
    }

    @Test
    fun `should not touch a line the user already edited by hand`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(4))

        val draft = lines(id)

        patchBatch(id, """{"lines": ["${draft[1]["id"]}"], "costCenter": "$HEALTH_COST_CENTER"}""").expectStatus().isOk

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(2)

        assertThat(lines(id).map { it["costCenter"].asMap()["name"] })
            .containsExactly("Financial test home", "Financial test health", "Financial test home", "Financial test home")
    }

    @Test
    fun `should replace what came from the memory in the lines that still came from it`() {

        rememberEstablishment()

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(5))

        val draft = lines(id)

        assertThat(draft.map { it["fromMemory"] }).containsOnly(true)
        assertThat(draft.map { it["costCenter"].asMap()["name"] }).containsOnly("Financial test health")

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(4)

        val after = lines(id)

        assertThat(after.map { it["costCenter"].asMap()["name"] }).containsOnly("Financial test home")
        assertThat(after.map { it["fromMemory"] }).containsOnly(false)
    }

    @Test
    fun `should not propagate to ignored lines, to linked lines or to lines with another action`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(6))

        val draft = lines(id)

        patchLine(id, draft[0], """{"action": "LINK"}""").expectStatus().isOk
        patchLine(id, draft[1], """{"action": "LINK", "link": {"kind": "PURCHASE", "id": "$PIZZA"}}""").expectStatus().isOk
        patchLine(id, draft[2], """{"action": "LINK"}""").expectStatus().isOk
        patchLine(id, draft[3], """{"action": "IGNORE"}""").expectStatus().isOk

        patchLine(id, draft[0], """{"name": "Lanche Exemplo"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(1)

        val after = lines(id)

        assertThat(after[2]["name"]).isEqualTo("Lanche Exemplo")
        assertThat(after[1]["name"]).isNotEqualTo("Lanche Exemplo")
        assertThat(after[3]["name"]).isNotEqualTo("Lanche Exemplo")
        assertThat(after[4]["name"]).isNotEqualTo("Lanche Exemplo")
        assertThat(after[5]["name"]).isNotEqualTo("Lanche Exemplo")
    }

    @Test
    fun `should not propagate to lines of another establishment`() {

        val id = upload(
            "card.ofx",
            card = CARD,
            content = statement(
                Entry("1", "2024-11-03", "-10.00", "Loja Exemplo 101"),
                Entry("2", "2024-11-04", "-11.00", "Mercado Exemplo 202"),
                Entry("3", "2024-11-05", "-12.00", "Loja Exemplo 303")
            )
        )

        val draft = lines(id)

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(1)

        assertThat(lines(id).map { it["costCenter"]?.asMap()?.get("name") })
            .containsExactly("Financial test home", null, "Financial test home")
    }

    @Test
    fun `should not propagate to lines of the opposite sign in a wallet import`() {

        val id = upload(
            "account.ofx",
            wallet = WALLET,
            content = accountStatement(
                Entry("1", "2024-11-03", "-10.00", "Loja Exemplo 101"),
                Entry("2", "2024-11-04", "11.00", "Loja Exemplo 202"),
                Entry("3", "2024-11-05", "-12.00", "Loja Exemplo 303")
            )
        )

        val draft = lines(id)

        assertThat(draft.map { it["action"] }).containsOnly("CREATE")

        patchLine(id, draft[0], """{"costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}""")
            .expectStatus().isOk
            .expectBody().jsonPath("$.propagatedLines").isEqualTo(1)

        val after = lines(id)

        assertThat(after[1]["costCenter"]).isNull()
        assertThat(after[1]["classification"]).isNull()
        assertThat(after[2]["classification"].asMap()["name"]).isEqualTo("Financial test gym")
    }

    @Test
    fun `should not propagate the edit of a batch`() {

        val id = upload("card.ofx", card = CARD, content = sameEstablishment(3))

        val draft = lines(id)

        patchBatch(
            id,
            """{"lines": ["${draft[0]["id"]}"], "costCenter": "$HOME_COST_CENTER", "classification": "$EXPENSE_CLASSIFICATION"}"""
        ).expectStatus().isOk

        val after = lines(id)

        assertThat(after[0]["costCenter"].asMap()["name"]).isEqualTo("Financial test home")
        assertThat(after[1]["costCenter"]).isNull()
        assertThat(after[2]["classification"]).isNull()
    }

    private fun sameEstablishment(count: Int): ByteArray = statement(
        *(1..count).map { index ->
            Entry("$index", "2024-11-%02d".format(index), "-${10 + index}.00", "Loja Exemplo ${100 + index}")
        }.toTypedArray()
    )

    private fun rememberEstablishment(displayName: String? = null) {
        dsl.insertInto(IMPORT_NAME_MEMORIES)
            .set(IMPORT_NAME_MEMORIES.EXTERNAL_ID, UUID.randomUUID())
            .set(IMPORT_NAME_MEMORIES.VERSION, 0)
            .set(IMPORT_NAME_MEMORIES.CREATED_ON, LocalDateTime.now())
            .set(IMPORT_NAME_MEMORIES.TARGET, "CARD")
            .set(IMPORT_NAME_MEMORIES.NORMALIZED_NAME, "loja exemplo")
            .set(IMPORT_NAME_MEMORIES.ACTION, "CREATE")
            .set(IMPORT_NAME_MEMORIES.ID_COST_CENTER, 9101L)
            .set(IMPORT_NAME_MEMORIES.ID_CLASSIFICATION, 9101L)
            .set(IMPORT_NAME_MEMORIES.DISPLAY_NAME, displayName)
            .execute()
    }
}
