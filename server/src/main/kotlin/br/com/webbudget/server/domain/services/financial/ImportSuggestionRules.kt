package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.Movement

internal abstract class ImportSuggestionRules {

    protected fun linkByMemory(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): Boolean {

        val memory = linkMemory(establishment) ?: return false

        val candidate = memory.recurringId?.let { recurringId ->
            sameValueMovement(line, recurringMovements(line, recurringId, state), state)
        } ?: state.context.purchases.firstOrNull { purchase ->
            state.isFree(purchase) && sameValue(purchase, line) && sameName(purchase, establishment, state)
        } ?: return false

        linkWithMemory(line, candidate, memory, state)

        return true
    }

    protected fun linkEstimateByMemory(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): Boolean {

        val memory = linkMemory(establishment) ?: return false

        val estimates = memory.recurringId?.let { recurringId ->
            recurringMovements(line, recurringId, state)
                .filter { it.estimated && (!state.import.isCard || sameInstallment(it, line)) }
        } ?: return false

        val candidate = estimateOfTheLine(line, estimates, state) ?: return false

        linkWithMemory(line, candidate, memory, state)

        return true
    }

    private fun sameValueMovement(line: ImportLine, movements: List<ImportCandidate>, state: ImportSuggestionState): ImportCandidate? {

        val periodOfTheLine = estimateOfTheLine(line, movements.filter { it.estimated }, state)?.financialPeriod?.id

        return movements.firstOrNull { movement ->
            sameValue(movement, line) &&
                (
                    !movement.estimated ||
                        if (state.import.isCard) {
                            sameInstallment(movement, line)
                        } else {
                            movement.financialPeriod!!.id == periodOfTheLine
                        }
                    )
        }
    }

    private fun estimateOfTheLine(line: ImportLine, estimates: List<ImportCandidate>, state: ImportSuggestionState): ImportCandidate? {

        if (state.import.isCard) {
            return estimates.firstOrNull()
        }

        return estimates
            .filter { it.financialPeriod!!.startingAt <= line.postedOn }
            .maxByOrNull { it.financialPeriod!!.startingAt }
    }

    private fun linkMemory(establishment: Establishment): ImportNameMemory? =
        establishment.memory?.takeIf { it.action == ImportAction.LINK }

    private fun recurringMovements(line: ImportLine, recurringId: Long, state: ImportSuggestionState): List<ImportCandidate> {

        val movementType = if (line.isCredit) Movement.Type.INCOME else Movement.Type.EXPENSE

        return state.context.movements.filter { movement ->
            state.isFree(movement) && movement.recurringId == recurringId && movement.movementType == movementType
        }
    }

    private fun linkWithMemory(line: ImportLine, candidate: ImportCandidate, memory: ImportNameMemory, state: ImportSuggestionState) {
        link(line, candidate, state)
        line.fromMemory = true
        memory.displayName?.let { line.name = it }
    }

    protected fun link(line: ImportLine, candidate: ImportCandidate, state: ImportSuggestionState) {

        line.action = ImportAction.LINK
        line.link = candidate
        state.use(candidate)
    }

    protected fun sameValue(candidate: ImportCandidate, line: ImportLine): Boolean =
        candidate.value.compareTo(line.absoluteValue) == 0

    protected fun sameInstallment(candidate: ImportCandidate, line: ImportLine): Boolean =
        if (line.installment != null) {
            candidate.installment == line.installment && candidate.installments == line.installments
        } else {
            candidate.installments == null
        }

    protected fun sameName(candidate: ImportCandidate, establishment: Establishment, state: ImportSuggestionState): Boolean =
        matchesKey(candidate.name, establishment, state)

    private fun matchesKey(name: String, establishment: Establishment, state: ImportSuggestionState): Boolean {

        val normalized = state.names.of(name)
        val displayKey = establishment.memory?.displayName?.let { state.names.of(it) }

        return normalized == establishment.key || normalized == displayKey
    }
}
