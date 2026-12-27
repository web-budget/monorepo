package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSuggestionContext
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Component
import java.time.LocalDate

@Component
class ImportSuggester internal constructor(private val normalizer: (String) -> String) {

    @Autowired
    constructor() : this(ImportNameMemory::normalize)

    fun suggest(import: Import, transactions: List<OfxTransaction>, context: ImportSuggestionContext): List<ImportLine> {

        val state = ImportSuggestionState(import, context, NormalizedNames(normalizer))
        val pairs = ImportLinePairing.pairLines(state.import, transactions)

        return transactions.mapIndexed { index, transaction ->

            val line = ImportLine(
                import = import,
                position = index + 1,
                postedOn = transaction.postedOn,
                value = transaction.amount,
                fitId = transaction.fitId,
                description = transaction.memo,
                name = transaction.name,
                installment = transaction.installment,
                installments = transaction.installments,
                kind = transaction.kind
            )

            val pair = pairs[index]?.let { it.reason to transactions[it.otherIndex].postedOn }

            suggestLine(line, state.names.of(transaction.name), pair, state)

            line.refreshDifferentValue()

            line
        }
    }

    private fun suggestLine(line: ImportLine, key: String, pair: Pair<String, LocalDate>?, state: ImportSuggestionState) {

        val importedBefore = importedBefore(line, key, state)

        if (importedBefore != null) {
            line.action = ImportAction.IGNORE
            line.alreadyImported = true
            line.ignoreReason = ImportLine.ALREADY_IMPORTED
            line.ignoreReasonOn = importedBefore.importedOn
            return
        }

        val suggested = if (state.import.isCard) {
            CardSuggestionRules.suggest(line, key, pair, state)
        } else {
            WalletSuggestionRules.suggest(line, key, state)
        }

        if (!suggested) {
            createWithMemory(line, key, state)
        }
    }

    private fun importedBefore(line: ImportLine, key: String, state: ImportSuggestionState): ImportedLine? =
        state.imported.find(line.fitId, line.value, line.description, line.postedOn, key)

    private fun createWithMemory(line: ImportLine, key: String, state: ImportSuggestionState) {

        line.action = ImportAction.CREATE

        state.applyMemory(line, state.context.memories[key])
    }
}
