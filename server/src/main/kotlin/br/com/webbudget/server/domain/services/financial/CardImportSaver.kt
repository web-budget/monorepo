package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.CardPurchase
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportBlocker
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportReimbursement
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.entities.financial.RecurringMovement
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVOICE_NOT_OPEN
import br.com.webbudget.server.infrastructure.repository.financial.CardPurchaseRepository
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringLaunchRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringMovementRepository
import org.springframework.stereotype.Component
import java.math.BigDecimal

interface ImportSaver {

    fun supports(import: Import): Boolean

    fun save(import: Import, lines: List<ImportLine>, invoice: Invoice?)

    fun undo(import: Import, lines: List<ImportLine>)

    fun blockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker>
}

@Component
class CardImportSaver(
    private val cardPurchaseService: CardPurchaseService,
    private val cardPurchaseRepository: CardPurchaseRepository,
    private val movementService: MovementService,
    private val movementRepository: MovementRepository,
    private val recurringLaunchService: RecurringLaunchService,
    private val recurringLaunchRepository: RecurringLaunchRepository,
    private val recurringMovementService: RecurringMovementService,
    private val recurringMovementRepository: RecurringMovementRepository,
    private val invoiceRepository: InvoiceRepository
) : ImportSaver {

    override fun supports(import: Import): Boolean = import.isCard

    override fun save(import: Import, lines: List<ImportLine>, invoice: Invoice?) {

        createPurchases(import, lines.filter { it.action == ImportAction.CREATE }, invoice!!)

        lines.forEach { line ->
            when (line.action) {
                ImportAction.LINK -> link(import, line, invoice)
                ImportAction.LAUNCH_RECURRING ->
                    launch(import, line, recurringMovementRepository.findByExternalId(line.link!!.externalId)!!, invoice)
                ImportAction.CREATE_RECURRING -> createRecurring(import, line, invoice)
                else -> Unit
            }
        }

        import.reimbursement?.let { reimbursement -> createReimbursement(import, reimbursement, invoice) }
    }

    override fun undo(import: Import, lines: List<ImportLine>) {

        undoCreate(lines.filter { it.action == ImportAction.CREATE })

        lines.asReversed().forEach { line ->
            when (line.action) {
                ImportAction.LINK -> undoLink(line)
                ImportAction.LAUNCH_RECURRING, ImportAction.CREATE_RECURRING -> undoLaunch(line)
                else -> Unit
            }
        }

        import.reimbursement?.let { reimbursement -> undoReimbursement(reimbursement) }
    }

    override fun blockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker> {

        val invoice = invoiceRepository.findByCardAndFinancialPeriod(import.card!!.id, import.financialPeriod.id)

        val invoiceBlockers = if (invoice?.isOpen() == true) emptyList() else listOf(ImportBlocker(INVOICE_NOT_OPEN))

        val records = findRecords(lines)

        return invoiceBlockers +
            lines.mapNotNull { line -> lineBlocker(import, line, records) } +
            listOfNotNull(reimbursementBlocker(import, reimbursementMovement))
    }

    private fun createReimbursement(import: Import, reimbursement: ImportReimbursement, invoice: Invoice) {

        val movement = Movement(
            name = reimbursement.name,
            type = Movement.Type.INCOME,
            value = reimbursement.value,
            dueDate = invoice.dueDate(),
            classification = reimbursement.classification,
            costCenter = reimbursement.costCenter,
            financialPeriod = import.financialPeriod
        )

        movementService.create(movement)

        reimbursement.movementId = movement.id
    }

    private fun undoReimbursement(reimbursement: ImportReimbursement) {

        reimbursement.movementId
            ?.let { movementId -> movementRepository.findById(movementId) }
            ?.let { movement -> movementService.delete(movement) }

        reimbursement.movementId = null
    }

    private fun reimbursementBlocker(import: Import, movement: Movement?): ImportBlocker? {

        val reimbursement = import.reimbursement ?: return null

        return if (movement?.isPaid() == true) {
            ImportBlocker(REIMBURSEMENT_RECEIVED, name = reimbursement.name, value = reimbursement.value)
        } else {
            null
        }
    }

    private fun createPurchases(import: Import, lines: List<ImportLine>, invoice: Invoice) {

        val purchases = lines.map { line ->
            CardPurchase(
                name = line.name,
                purchasedOn = line.postedOn,
                value = line.absoluteValue,
                classification = line.classification!!,
                costCenter = line.costCenter!!,
                card = import.card!!,
                financialPeriod = import.financialPeriod,
                invoice = invoice
            )
        }

        cardPurchaseService.createAll(purchases)

        lines.zip(purchases).forEach { (line, purchase) -> line.createdPurchaseId = purchase.id }
    }

    private fun link(import: Import, line: ImportLine, invoice: Invoice) {

        val link = line.link!!

        if (link.kind == ImportCandidateKind.PURCHASE) {

            val purchase = cardPurchaseRepository.findByExternalId(link.externalId)!!

            line.previousValue = previousValue(purchase.value, line)

            if (line.previousValue != null) {
                purchase.value = line.absoluteValue
                cardPurchaseService.update(purchase)
            }

            return
        }

        val movement = movementRepository.findByExternalId(link.externalId)!!

        line.previousValue = previousValue(movement.value, line)
        line.previousEstimated = movement.estimated

        adjustValue(movement, line)
        pay(import, line, movement, invoice)
    }

    private fun createRecurring(import: Import, line: ImportLine, invoice: Invoice) {

        val recurring = RecurringMovement(
            name = line.name,
            type = Movement.Type.EXPENSE,
            valueKind = RecurringMovement.ValueKind.FIXED,
            value = line.absoluteValue,
            installments = line.installments,
            firstInstallment = line.installment ?: 1,
            autoLaunch = true,
            active = true,
            classification = line.classification!!,
            costCenter = line.costCenter!!,
            card = import.card
        )

        recurringMovementService.create(recurring)

        line.createdRecurringId = recurring.id

        launch(import, line, recurring, invoice)
    }

    private fun launch(import: Import, line: ImportLine, recurring: RecurringMovement, invoice: Invoice) {

        val movement = recurringLaunchService.launchExtra(recurring, import.financialPeriod, 1, null).launched.single().movement

        line.createdMovementId = movement.id

        adjustValue(movement, line)
        pay(import, line, movement, invoice)
    }

    private fun pay(import: Import, line: ImportLine, movement: Movement, invoice: Invoice) {
        movementService.pay(movement, Payment(wallet = null, paidOn = line.postedOn, card = import.card, invoice = invoice))
    }

    private fun adjustValue(movement: Movement, line: ImportLine) {

        if (movement.value.compareTo(line.absoluteValue) != 0) {
            movement.value = line.absoluteValue
            movementService.update(movement)
        }
    }

    private fun previousValue(current: BigDecimal, line: ImportLine): BigDecimal? =
        current.takeIf { it.compareTo(line.absoluteValue) != 0 }

    private fun undoCreate(lines: List<ImportLine>) {

        cardPurchaseService.deleteAll(cardPurchaseRepository.findByIds(lines.map { it.createdPurchaseId!! }))

        lines.forEach { it.createdPurchaseId = null }
    }

    private fun undoLink(line: ImportLine) {

        val link = line.link!!

        if (link.kind == ImportCandidateKind.PURCHASE) {

            val purchase = cardPurchaseRepository.findByExternalId(link.externalId)!!

            line.previousValue?.let {
                purchase.value = it
                cardPurchaseService.update(purchase)
            }
        } else {
            restore(line, movementService.undoPayment(movementRepository.findByExternalId(link.externalId)!!))
        }

        line.previousValue = null
        line.previousEstimated = false
    }

    private fun restore(line: ImportLine, movement: Movement) {

        if (line.previousValue == null && !line.previousEstimated) {
            return
        }

        line.previousValue?.let { movement.value = it }
        movement.estimated = line.previousEstimated
        movementService.update(movement)
    }

    private fun undoLaunch(line: ImportLine) {

        val movement = movementService.undoPayment(movementRepository.findById(line.createdMovementId!!)!!)

        movementService.delete(movement)

        line.createdMovementId = null

        line.createdRecurringId?.let { recurringId ->
            recurringMovementService.delete(recurringMovementRepository.findByIds(listOf(recurringId)).single())
            line.createdRecurringId = null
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
