package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import java.time.LocalDate

internal object CardSuggestionRules : ImportSuggestionRules() {

    fun suggest(line: ImportLine, key: String, pair: Pair<String, LocalDate>?, state: ImportSuggestionState): Boolean =
        ignoreCardLine(line, pair) ||
            linkRecurringLaunch(line, key, state) ||
            linkByMemory(line, key, state) ||
            linkCardEstimate(line, key, state) ||
            linkEstimateByMemory(line, key, state) ||
            launchRecurring(line, key, state) ||
            createRecurring(line, key, state)

    private fun ignoreCardLine(line: ImportLine, pair: Pair<String, LocalDate>?): Boolean {

        val reason = when {
            line.kind == OfxTransactionKind.PAYMENT_RECEIVED -> ImportLine.PAYMENT_RECEIVED
            pair != null -> pair.first
            line.isCredit -> ImportLine.CREDIT
            else -> return false
        }

        line.action = ImportAction.IGNORE
        line.ignoreReason = reason
        line.ignoreReasonOn = pair?.second

        return true
    }

    private fun linkRecurringLaunch(line: ImportLine, key: String, state: ImportSuggestionState): Boolean {

        val card = state.import.card!!

        val candidate = state.context.movements.firstOrNull { movement ->
            state.isFree(movement) &&
                movement.recurringCardId == card.id &&
                sameValue(movement, line) &&
                sameInstallment(movement, line) &&
                (line.installment != null || sameName(movement, key, state))
        } ?: return false

        link(line, candidate, state)

        return true
    }

    private fun linkCardEstimate(line: ImportLine, key: String, state: ImportSuggestionState): Boolean {

        val card = state.import.card!!

        val candidate = state.context.movements.firstOrNull { movement ->
            state.isFree(movement) &&
                movement.estimated &&
                movement.recurringCardId == card.id &&
                sameInstallment(movement, line) &&
                sameName(movement, key, state)
        } ?: return false

        link(line, candidate, state)

        return true
    }

    private fun launchRecurring(line: ImportLine, key: String, state: ImportSuggestionState): Boolean {

        val candidate = state.context.recurringMovements.firstOrNull { recurring ->
            state.isFree(recurring) &&
                sameValue(recurring, line) &&
                if (line.installment != null) {
                    recurring.installments == line.installments && recurring.installment == line.installment
                } else {
                    recurring.installments == null && sameName(recurring, key, state)
                }
        } ?: return false

        line.action = ImportAction.LAUNCH_RECURRING
        line.link = candidate
        state.use(candidate)

        return true
    }

    private fun createRecurring(line: ImportLine, key: String, state: ImportSuggestionState): Boolean {

        if (line.installment == null) {
            return false
        }

        line.action = ImportAction.CREATE_RECURRING
        state.applyMemory(line, state.context.memories[key])

        return true
    }
}
