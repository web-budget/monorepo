package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import java.math.BigDecimal
import java.time.LocalDate

internal class NormalizedNames(
    private val normalizer: (String) -> String = ImportNameMemory::normalize
) {

    private val cache = HashMap<String, String>()

    fun of(name: String): String = cache.getOrPut(name) { normalizer(name) }
}

internal class ImportedLineIndex(lines: List<ImportedLine>, card: Boolean, private val names: NormalizedNames) {

    private val byIdentity = HashMap<IdentityKey, IndexedLine>()
    private val byCardLine = HashMap<CardLineKey, IndexedLine>()

    init {
        lines.forEachIndexed { position, line ->
            val indexed = IndexedLine(position, line)
            byIdentity.putIfAbsent(IdentityKey(line.fitId, line.value.stripTrailingZeros(), line.description), indexed)
            if (card) {
                byCardLine.putIfAbsent(
                    CardLineKey(line.postedOn, line.value.stripTrailingZeros(), names.of(line.name)),
                    indexed
                )
            }
        }
    }

    fun find(fitId: String, value: BigDecimal, description: String, postedOn: LocalDate, key: String): ImportedLine? {

        val canonical = value.stripTrailingZeros()

        val identity = byIdentity[IdentityKey(fitId, canonical, description)]
        val cardLine = byCardLine[CardLineKey(postedOn, canonical, key)]

        return listOfNotNull(identity, cardLine).minByOrNull { it.position }?.line
    }

    private class IndexedLine(val position: Int, val line: ImportedLine)

    private data class IdentityKey(val fitId: String, val value: BigDecimal, val description: String) : Comparable<IdentityKey> {

        override fun compareTo(other: IdentityKey): Int = compareValuesBy(this, other, IdentityKey::fitId, IdentityKey::value, IdentityKey::description)
    }

    private data class CardLineKey(val postedOn: LocalDate, val value: BigDecimal, val key: String) : Comparable<CardLineKey> {

        override fun compareTo(other: CardLineKey): Int = compareValuesBy(this, other, CardLineKey::postedOn, CardLineKey::value, CardLineKey::key)
    }
}
