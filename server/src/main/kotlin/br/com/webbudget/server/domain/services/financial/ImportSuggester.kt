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

            suggestLine(line, establishmentOf(transaction, state), pair, state)

            line.refreshDifferentValue()

            line
        }
    }

    private fun establishmentOf(transaction: OfxTransaction, state: ImportSuggestionState): Establishment {

        val derivedKey = state.names.of(transaction.derivedName)

        return Establishment(
            key = state.names.of(transaction.name),
            derivedKey = derivedKey,
            memory = state.context.memories[derivedKey]
        )
    }

    private fun suggestLine(line: ImportLine, establishment: Establishment, pair: Pair<String, LocalDate>?, state: ImportSuggestionState) {

        val importedBefore = importedBefore(line, establishment, state)

        if (importedBefore != null) {
            line.action = ImportAction.IGNORE
            line.alreadyImported = true
            line.ignoreReason = ImportLine.ALREADY_IMPORTED
            line.ignoreReasonOn = importedBefore.importedOn
            return
        }

        val suggested = if (state.import.isCard) {
            CardSuggestionRules.suggest(line, establishment, pair, state)
        } else {
            WalletSuggestionRules.suggest(line, establishment, state)
        }

        if (!suggested) {
            createWithMemory(line, establishment, state)
        }
    }

    private fun importedBefore(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): ImportedLine? =
        state.imported.find(line.fitId, line.value, line.description, line.postedOn, establishment.derivedKey)

    private fun createWithMemory(line: ImportLine, establishment: Establishment, state: ImportSuggestionState) {

        line.action = ImportAction.CREATE

        state.applyMemory(line, establishment.memory)
    }
}
