package br.com.webbudget.server.domain.entities.financial

import br.com.webbudget.server.domain.entities.PersistentEntity
import java.math.BigDecimal
import java.text.Normalizer
import java.time.LocalDate

class ImportNameMemory(
    val target: Import.Target,
    val normalizedName: String,
    var action: ImportAction,
    var costCenter: CostCenterReference?,
    var classification: ClassificationReference?,
    var wallet: WalletReference?,
    var recurringId: Long?,
    var compartment: ImportCompartment? = null,
    var displayName: String? = null
) : PersistentEntity() {

    companion object {

        private val DIACRITICS = Regex("\\p{M}+")
        private val NON_ALPHANUMERIC = Regex("[^a-z0-9]+")

        fun normalize(name: String): String {

            val plain = Normalizer.normalize(name, Normalizer.Form.NFD)
                .replace(DIACRITICS, "")
                .lowercase()
                .replace(NON_ALPHANUMERIC, " ")
                .trim()
                .take(MAX_LENGTH)

            val withoutDigitWords = plain.split(' ')
                .filter { word -> word.isNotEmpty() && word.none { it.isDigit() } }
                .joinToString(" ")

            return withoutDigitWords.ifEmpty { plain }
        }

        private const val MAX_LENGTH = 150
    }
}

class ImportedLine(
    val fitId: String,
    val value: BigDecimal,
    val description: String,
    val postedOn: LocalDate,
    val name: String,
    val importedOn: LocalDate?
)

class ImportSuggestionContext(
    val importedBefore: List<ImportedLine>,
    val memories: Map<String, ImportNameMemory>,
    val movements: List<ImportCandidate>,
    val purchases: List<ImportCandidate>,
    val invoicePayments: List<ImportCandidate>,
    val transfers: List<ImportCandidate>,
    val recurringMovements: List<ImportCandidate>
)
