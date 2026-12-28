package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.CardPurchase
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportBlocker
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVOICE_NOT_OPEN
import br.com.webbudget.server.infrastructure.repository.financial.CardPurchaseRepository
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringLaunchRepository
import org.springframework.stereotype.Component

@Component
class CardImportUndoBlockers(
    private val cardPurchaseRepository: CardPurchaseRepository,
    private val movementRepository: MovementRepository,
    private val recurringLaunchRepository: RecurringLaunchRepository,
    private val invoiceRepository: InvoiceRepository
) {

    fun find(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker> {

        val invoice = invoiceRepository.findByCardAndFinancialPeriod(import.card!!.id, import.financialPeriod.id)

        val invoiceBlockers = if (invoice?.isOpen() == true) emptyList() else listOf(ImportBlocker(INVOICE_NOT_OPEN))

        val records = findRecords(lines)

        return invoiceBlockers +
            lines.mapNotNull { line -> lineBlocker(import, line, records) } +
            listOfNotNull(reimbursementBlocker(import, reimbursementMovement))
    }

    private fun reimbursementBlocker(import: Import, movement: Movement?): ImportBlocker? {

        val reimbursement = import.reimbursement ?: return null

        return if (movement?.isPaid() == true) {
            ImportBlocker(REIMBURSEMENT_RECEIVED, name = reimbursement.name, value = reimbursement.value)
        } else {
            null
        }
    }

    private fun findRecords(lines: List<ImportLine>): CardImportRecords {

        val purchaseIds = lines.mapNotNull { line ->
            when (line.action) {
                ImportAction.CREATE -> line.createdPurchaseId
                ImportAction.LINK -> line.link?.takeIf { it.kind == ImportCandidateKind.PURCHASE }?.id
                else -> null
            }
        }

        val movementIds = lines.mapNotNull { line ->
            when (line.action) {
                ImportAction.LINK -> line.link?.takeIf { it.kind == ImportCandidateKind.MOVEMENT }?.id
                ImportAction.LAUNCH_RECURRING, ImportAction.CREATE_RECURRING -> line.createdMovementId
                else -> null
            }
        }

        return CardImportRecords(
            purchases = cardPurchaseRepository.findByIds(purchaseIds).associateBy { it.id!! },
            movements = movementRepository.findByIds(movementIds).associateBy { it.id!! },
            launches = recurringLaunchRepository.countByRecurringMovements(lines.mapNotNull { it.createdRecurringId })
        )
    }

    private fun lineBlocker(import: Import, line: ImportLine, records: CardImportRecords): ImportBlocker? {

        val reason = when (line.action) {
            ImportAction.CREATE -> createBlocker(line, records)
            ImportAction.LINK -> linkBlocker(import, line, records)
            ImportAction.LAUNCH_RECURRING, ImportAction.CREATE_RECURRING -> launchBlocker(import, line, records)
            else -> null
        }

        return reason?.let { ImportBlocker(it, line.position, line.name) }
    }

    private fun createBlocker(line: ImportLine, records: CardImportRecords): String? {

        val purchase = records.purchases[line.createdPurchaseId]

        return PURCHASE_CHANGED.takeUnless {
            purchase?.value?.compareTo(line.absoluteValue) == 0 && purchase.name == line.name
        }
    }

    private fun linkBlocker(import: Import, line: ImportLine, records: CardImportRecords): String? {

        val link = line.link

        val changed = if (link?.kind == ImportCandidateKind.PURCHASE) {
            records.purchases[link.id]?.value?.compareTo(line.absoluteValue) != 0
        } else {
            !isPaidOnCard(records.movements[link?.id], import)
        }

        return LINK_CHANGED.takeIf { changed }
    }

    private fun launchBlocker(import: Import, line: ImportLine, records: CardImportRecords): String? {

        val movement = records.movements[line.createdMovementId]
        val launches = line.createdRecurringId?.let { records.launches[it] ?: 0 } ?: 1

        return when {
            !isPaidOnCard(movement, import) -> LAUNCH_CHANGED
            launches != 1 -> RECURRING_LAUNCHED_ELSEWHERE
            else -> null
        }
    }

    private fun isPaidOnCard(movement: Movement?, import: Import): Boolean =
        movement?.payment?.card?.id == import.card!!.id

    private class CardImportRecords(
        val purchases: Map<Long, CardPurchase>,
        val movements: Map<Long, Movement>,
        val launches: Map<Long, Int>
    )

    companion object {
        const val PURCHASE_CHANGED = "created-purchase-changed"
        const val LINK_CHANGED = "linked-entry-changed"
        const val LAUNCH_CHANGED = "launched-movement-changed"
        const val RECURRING_LAUNCHED_ELSEWHERE = "recurring-launched-elsewhere"
        const val REIMBURSEMENT_RECEIVED = "reimbursement-received"
    }
}
