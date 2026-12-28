package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class ImportSuggesterNameMemoryTest : BaseImportSuggesterTest() {

    @Test
    fun `should drop the words with a digit from the key`() {

        assertThat(ImportNameMemory.normalize("IFOOD *8F3K2")).isEqualTo("ifood")
        assertThat(ImportNameMemory.normalize("LOJA 0231 CENTRO")).isEqualTo("loja centro")
        assertThat(ImportNameMemory.normalize("12345")).isEqualTo("12345")
        assertThat(ImportNameMemory.normalize("Pedido 77 99")).isEqualTo("pedido")
        assertThat(ImportNameMemory.normalize("*** 4a")).isEqualTo("4a")
    }

    @Test
    fun `should find the memory by the key without the digit words and apply the display name`() {

        val remembered = memory("Ifood", ImportAction.CREATE, displayName = "Delivery")

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-30.00", "IFOOD *8F3K2"), transaction("2", "-30.00", "Other shop")),
            context(memories = memories(remembered))
        )

        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[0].name).isEqualTo("Delivery")
        assertThat(lines[0].description).isEqualTo("IFOOD *8F3K2")
        assertThat(lines[0].costCenter).isSameAs(costCenter)
        assertThat(lines[1].fromMemory).isFalse()
        assertThat(lines[1].name).isEqualTo("Other shop")
    }

    @Test
    fun `should keep each memory of the long names that collide in the cut name`() {

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "-30.00", "Shop").copy(derivedName = "Shop north"),
                transaction("2", "-30.00", "Shop").copy(derivedName = "Shop south")
            ),
            context(memories = memories(memory("Shop north", ImportAction.IGNORE)))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.IGNORE)
        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[1].fromMemory).isFalse()
    }

    @Test
    fun `should keep the name of the file when the memory has no display name`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-30.00", "Ifood")),
            context(memories = memories(memory("Ifood", ImportAction.CREATE)))
        )

        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[0].name).isEqualTo("Ifood")
    }

    @Test
    fun `should apply the display name when the memory links the line and match the candidates by the key or by the display name`() {

        val remembered = memory("Gym", ImportAction.LINK, displayName = "Fitness club")

        val byKey = candidate(ImportCandidateKind.PURCHASE, 1, "Gym 5", "80.00")
        val byDisplayName = candidate(ImportCandidateKind.PURCHASE, 2, "Fitness club", "90.00")
        val byOtherName = candidate(ImportCandidateKind.PURCHASE, 3, "Fitness", "70.00")

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-80.00", "GYM 77"),
                transaction("2", "-90.00", "GYM 78"),
                transaction("3", "-70.00", "GYM 79")
            ),
            context(memories = memories(remembered), purchases = listOf(byKey, byDisplayName, byOtherName))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[0].link).isSameAs(byKey)
        assertThat(lines[0].name).isEqualTo("Fitness club")
        assertThat(lines[1].link).isSameAs(byDisplayName)
        assertThat(lines[1].name).isEqualTo("Fitness club")
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[2].link).isNull()
    }

    @Test
    fun `should normalize each distinct name once per processing, however large the history and the candidates are`() {

        val calls = mutableListOf<String>()
        val countingSuggester = ImportSuggester { name -> calls.add(name); ImportNameMemory.normalize(name) }

        val history = (1..600).map { index ->
            ImportedLine("fit-$index", BigDecimal("-10.00"), "Description $index", LocalDate.of(2026, 11, 1), "Old shop ${index % 20}", null)
        }
        val purchases = (1..300).map { index -> candidate(ImportCandidateKind.PURCHASE, index.toLong(), "Purchase ${index % 10}", "10.00") }
        val remembered = memory("File shop 0", ImportAction.LINK, displayName = "Display shop")

        val transactions = (0 until 200).map { index ->
            transaction("new-$index", "-10.00", "File shop ${index % 5}")
        }

        countingSuggester.suggest(cardImport, transactions, context(importedBefore = history, memories = memories(remembered), purchases = purchases))

        val distinctNames = 20 + 10 + 5 + 1

        assertThat(calls.size).isLessThanOrEqualTo(distinctNames)
        assertThat(calls).doesNotHaveDuplicates()
    }

    @Test
    fun `should normalize the names of the memory`() {

        assertThat(ImportNameMemory.normalize("  São João & Café - LTDA ")).isEqualTo("sao joao cafe ltda")
        assertThat(ImportNameMemory.normalize("A".repeat(200))).hasSize(150)
    }
}
