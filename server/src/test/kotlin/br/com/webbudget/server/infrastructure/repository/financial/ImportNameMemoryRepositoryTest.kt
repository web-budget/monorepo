package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.text.Normalizer
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit
import java.util.UUID
import javax.xml.parsers.DocumentBuilderFactory

@Sql("/sql/financial/clear-tables.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class ImportNameMemoryRepositoryTest : BaseContextTest() {

    @Autowired
    private lateinit var importNameMemoryRepository: ImportNameMemoryRepository

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should save and read the display name and update it on the next save of the same key`() {

        importNameMemoryRepository.saveAll(listOf(memory("ifood", displayName = "Delivery")))
        importNameMemoryRepository.saveAll(listOf(memory("padaria", displayName = null)))

        val found = importNameMemoryRepository.findByNames(Import.Target.CARD, listOf("ifood", "padaria"))

        assertThat(found["ifood"]!!.displayName).isEqualTo("Delivery")
        assertThat(found["padaria"]!!.displayName).isNull()

        importNameMemoryRepository.saveAll(listOf(memory("ifood", displayName = "Lanches")))
        importNameMemoryRepository.saveAll(listOf(memory("padaria", displayName = "Pão")))

        val updated = importNameMemoryRepository.findByNames(Import.Target.CARD, listOf("ifood", "padaria"))

        assertThat(updated["ifood"]!!.displayName).isEqualTo("Lanches")
        assertThat(updated["padaria"]!!.displayName).isEqualTo("Pão")

        importNameMemoryRepository.saveAll(listOf(memory("ifood", displayName = null)))

        assertThat(importNameMemoryRepository.findByNames(Import.Target.CARD, listOf("ifood"))["ifood"]!!.displayName).isNull()
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES)).isEqualTo(2)
    }

    @Test
    fun `should keep the last of the memories of the same key saved together`() {

        importNameMemoryRepository.saveAll(listOf(memory("ifood", displayName = "Delivery"), memory("ifood", displayName = "Lanches")))

        assertThat(importNameMemoryRepository.findByNames(Import.Target.CARD, listOf("ifood"))["ifood"]!!.displayName).isEqualTo("Lanches")
        assertThat(dsl.fetchCount(IMPORT_NAME_MEMORIES)).isEqualTo(1)
    }

    @Test
    fun `should convert the stored keys to the stronger key keeping the most recent one of each target`() {

        val now = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS)

        insert("CARD", "ifood 8f3k2", now.minusDays(3), null)
        insert("CARD", "ifood 1x2y", now.minusDays(1), null)
        insert("CARD", "ifood", now.minusDays(5), null)
        insert("WALLET", "ifood 7", now.minusDays(9), now.minusDays(2))
        insert("CARD", "loja 0231 centro", now, null)
        insert("CARD", "12345", now, null)
        insert("CARD", "padaria sao joao", now, null)
        insert("CARD", "pedido 77 99", now, null)
        insert("CARD", "tie 1", now.minusDays(7), null)
        insert("CARD", "tie 2", now.minusDays(7), null)

        runKeyConversion()

        val keys = dsl.select(IMPORT_NAME_MEMORIES.TARGET, IMPORT_NAME_MEMORIES.NORMALIZED_NAME)
            .from(IMPORT_NAME_MEMORIES)
            .fetch { it[IMPORT_NAME_MEMORIES.TARGET] to it[IMPORT_NAME_MEMORIES.NORMALIZED_NAME] }

        assertThat(keys).containsExactlyInAnyOrder(
            "CARD" to "ifood",
            "WALLET" to "ifood",
            "CARD" to "loja centro",
            "CARD" to "12345",
            "CARD" to "padaria sao joao",
            "CARD" to "pedido",
            "CARD" to "tie"
        )

        assertThat(
            dsl.select(IMPORT_NAME_MEMORIES.CREATED_ON)
                .from(IMPORT_NAME_MEMORIES)
                .where(IMPORT_NAME_MEMORIES.TARGET.eq("CARD"), IMPORT_NAME_MEMORIES.NORMALIZED_NAME.eq("ifood"))
                .fetchSingle(IMPORT_NAME_MEMORIES.CREATED_ON)
        ).isEqualTo(now.minusDays(1))
    }

    @Test
    fun `should convert the keys the same way the application normalizes the names`() {

        val names = listOf("IFOOD *8F3K2", "LOJA 0231 CENTRO", "12345", "Pedido 77 99", "Padaria São João & Café", "A1 B2 C", "*** 4a")

        val now = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS)

        names.forEachIndexed { index, name ->
            insert("CARD", legacyKey(name), now.minusDays(index.toLong()), null)
        }

        runKeyConversion()

        val converted = dsl.select(IMPORT_NAME_MEMORIES.NORMALIZED_NAME)
            .from(IMPORT_NAME_MEMORIES)
            .fetch(IMPORT_NAME_MEMORIES.NORMALIZED_NAME)

        assertThat(converted).containsExactlyInAnyOrderElementsOf(names.map { ImportNameMemory.normalize(it) }.toSet())
    }

    private fun legacyKey(name: String): String = Normalizer.normalize(name, Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "")
        .lowercase()
        .replace(Regex("[^a-z0-9]+"), " ")
        .trim()

    private fun memory(normalizedName: String, displayName: String?) = ImportNameMemory(
        target = Import.Target.CARD,
        normalizedName = normalizedName,
        action = ImportAction.CREATE,
        costCenter = null,
        classification = null,
        wallet = null,
        recurringId = null,
        displayName = displayName
    )

    private fun insert(target: String, normalizedName: String, createdOn: LocalDateTime, lastUpdate: LocalDateTime?) {
        dsl.insertInto(IMPORT_NAME_MEMORIES)
            .set(IMPORT_NAME_MEMORIES.EXTERNAL_ID, UUID.randomUUID())
            .set(IMPORT_NAME_MEMORIES.VERSION, 0)
            .set(IMPORT_NAME_MEMORIES.CREATED_ON, createdOn)
            .set(IMPORT_NAME_MEMORIES.LAST_UPDATE, lastUpdate)
            .set(IMPORT_NAME_MEMORIES.TARGET, target)
            .set(IMPORT_NAME_MEMORIES.NORMALIZED_NAME, normalizedName)
            .set(IMPORT_NAME_MEMORIES.ACTION, ImportAction.CREATE.name)
            .execute()
    }

    private fun runKeyConversion() {

        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(javaClass.getResourceAsStream("/db/changelog/changes/2026/12/01-1000-import-memory-key-and-display-name.xml"))

        val conversion = document.getElementsByTagName("changeSet").let { changeSets ->
            (0 until changeSets.length).map { changeSets.item(it) }
                .first { it.attributes.getNamedItem("id").nodeValue == "01-1000-2" }
        }

        val sql = (0 until conversion.childNodes.length).map { conversion.childNodes.item(it) }
            .first { it.nodeName == "sql" }
            .textContent

        dsl.transaction { configuration ->
            sql.split(";").map { it.trim() }.filter { it.isNotEmpty() }.forEach { configuration.dsl().execute(it) }
        }
    }
}
