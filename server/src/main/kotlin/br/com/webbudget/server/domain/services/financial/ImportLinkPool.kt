package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportLinkReference
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_LINK_NOT_AVAILABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_REIMBURSEMENT_VALUE_MISMATCH
import br.com.webbudget.server.infrastructure.repository.financial.ImportCandidateRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportLineRepository
import org.springframework.stereotype.Component

@Component
class ImportLinkPool(
    private val importLineRepository: ImportLineRepository,
    private val importCandidateRepository: ImportCandidateRepository
) {

    fun available(import: Import, line: ImportLine): List<ImportCandidate> {

        if (line.action == ImportAction.COMPARTMENT) {
            return importCandidateRepository.findCompartments(import.wallet!!.id)
        }

        val used = usedTargets(import, line)

        return pool(import, line).filter { candidate -> (candidate.kind to candidate.id) !in used }
    }

    fun resolve(line: ImportLine, reference: ImportLinkReference): ImportCandidate {

        val taken = usedTargets(line.import, line)

        return pool(line.import, line).firstOrNull { candidate ->
            candidate.kind == reference.kind &&
                candidate.externalId == reference.externalId &&
                (candidate.kind to candidate.id) !in taken
        } ?: throw linkRefusal(line, reference)
    }

    private fun linkRefusal(line: ImportLine, reference: ImportLinkReference): DomainException {

        val reimbursementWithOtherValue = line.action == ImportAction.LINK &&
            candidatesToLink(line.import, line).any { candidate ->
                candidate.reimbursement &&
                    candidate.value.compareTo(line.absoluteValue) != 0 &&
                    candidate.kind == reference.kind &&
                    candidate.externalId == reference.externalId
            }

        return if (reimbursementWithOtherValue) {
            DomainException("A reimbursement can only be linked to a credit of the same value", IMPORT_REIMBURSEMENT_VALUE_MISMATCH)
        } else {
            DomainException("The link target is not available for this line", IMPORT_LINK_NOT_AVAILABLE)
        }
    }

    private fun usedTargets(import: Import, line: ImportLine): Set<Pair<ImportCandidateKind, Long>> =
        importLineRepository.findUsedTargets(import, line.id!!)

    private fun pool(import: Import, line: ImportLine): List<ImportCandidate> = when (line.action) {
        ImportAction.LINK -> linkPool(import, line)
        ImportAction.INVOICE_PAYMENT -> importCandidateRepository.findOpenInvoicePayments()
        ImportAction.LAUNCH_RECURRING -> importCandidateRepository.findLaunchableRecurringMovements(
            import.card!!.externalId,
            import.financialPeriod.externalId
        )

        else -> emptyList()
    }

    private fun linkPool(import: Import, line: ImportLine): List<ImportCandidate> =
        candidatesToLink(import, line).filter { candidate -> !candidate.reimbursement || candidate.value.compareTo(line.absoluteValue) == 0 }

    private fun candidatesToLink(import: Import, line: ImportLine): List<ImportCandidate> {

        val card = import.card

        if (card != null) {
            return importCandidateRepository.findOpenMovements(import.financialPeriod.id, Movement.Type.EXPENSE) +
                importCandidateRepository.findLoosePurchases(card.id, import.financialPeriod.id)
        }

        if (line.isCredit) {
            return importCandidateRepository.findOpenMovements(null, Movement.Type.INCOME)
        }

        val walletId = import.wallet!!.id

        return importCandidateRepository.findOpenMovements(null, Movement.Type.EXPENSE) +
            importCandidateRepository.findTransfers(
                walletId,
                line.postedOn.minusDays(LINK_WINDOW_DAYS),
                line.postedOn.plusDays(LINK_WINDOW_DAYS)
            ).filter { transfer -> transfer.fromWalletId == walletId }
    }

    companion object {
        private const val LINK_WINDOW_DAYS = 30L
    }
}
