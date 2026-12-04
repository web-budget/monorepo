package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import java.math.BigDecimal
import java.time.LocalDate

class ImportedLineIndexTest {

    private val day = LocalDate.of(2026, 11, 1)

    @Test
    fun `should normalize each distinct name of the history once, no matter how many lines look it up`() {

        val calls = mutableListOf<String>()
        val names = NormalizedNames { name -> calls.add(name); ImportNameMemory.normalize(name) }

        val history = (1..2000).map { index ->
            ImportedLine("fit-$index", BigDecimal("-10.00"), "Description $index", day, "Shop ${index % 50}", day)
        }

        val index = ImportedLineIndex(history, card = true, names = names)

        assertThat(calls).hasSize(50)

        repeat(2000) { position ->
            index.find("new-$position", BigDecimal("-10.0"), "Other $position", day, "never matches $position")
        }

        assertThat(calls).hasSize(50)
    }

    @Test
    @Timeout(10)
    fun `should keep the cost bounded when the identities of the history collide on the hash`() {

        fun colliding(position: Int): String = (0 until 16).joinToString("") { block -> if ((position shr block) and 1 == 0) "Aa" else "BB" }

        val history = (0 until 30000).map { position ->
            ImportedLine(colliding(position), BigDecimal("-10.00"), "Shop", day, "Shop", day)
        }

        val index = ImportedLineIndex(history, card = false, names = NormalizedNames())

        repeat(3000) { position ->
            assertThat(index.find(colliding(position + 30000 + 30000), BigDecimal("-10.0"), "Shop", day, "shop")).isNull()
        }
        assertThat(index.find(colliding(7), BigDecimal("-10.0"), "Shop", day, "shop")).isSameAs(history[7])
    }

    @Test
    fun `should not normalize the names of the history for a wallet`() {

        val calls = mutableListOf<String>()
        val names = NormalizedNames { name -> calls.add(name); ImportNameMemory.normalize(name) }

        val history = listOf(ImportedLine("a", BigDecimal("-10.00"), "Shop", day, "Shop", day))

        val index = ImportedLineIndex(history, card = false, names = names)

        assertThat(index.find("a", BigDecimal("-10.0"), "Shop", day, "shop")).isSameAs(history[0])
        assertThat(index.find("b", BigDecimal("-10.0"), "Shop", day, "shop")).isNull()
        assertThat(calls).isEmpty()
    }

    @Test
    fun `should pick the first line of the history when more than one matches`() {

        val first = ImportedLine("x", BigDecimal("-10.00"), "Other", day, "Shop 1", day.minusDays(3))
        val second = ImportedLine("a", BigDecimal("-10"), "Shop", day, "Shop 2", day.minusDays(2))
        val third = ImportedLine("a", BigDecimal("-10.000"), "Shop", day, "Shop 3", day.minusDays(1))

        val index = ImportedLineIndex(listOf(first, second, third), card = true, names = NormalizedNames())

        assertThat(index.find("a", BigDecimal("-10.0"), "Shop", day, "shop")).isSameAs(first)
        assertThat(index.find("a", BigDecimal("-10.0"), "Shop", day.plusDays(1), "shop")).isSameAs(second)
        assertThat(index.find("zzz", BigDecimal("-10.0"), "Shop", day.plusDays(1), "shop")).isNull()
    }
}
