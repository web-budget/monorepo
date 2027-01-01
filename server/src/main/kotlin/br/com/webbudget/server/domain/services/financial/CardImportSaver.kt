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
import br.com.webbudget.server.infrastructure.repository.financial.CardPurchaseRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringMovementRepository
import org.springframework.stereotype.Component
import java.time.LocalDate

@Component
class CardImportSaver(
    private val cardPurchaseService: CardPurchaseService,
    private val cardPurchaseRepository: CardPurchaseRepository,
    private val movementService: MovementService,
    private val movementRepository: MovementRepository,
    private val recurringLaunchService: RecurringLaunchService,
    private val recurringMovementService: RecurringMovementService,
    private val recurringMovementRepository: RecurringMovementRepository,
    private val movementSettlement: ImportMovementSettlement,
    private val undoBlockers: CardImportUndoBlockers
) : ImportSaver {

    override fun supports(import: Import): Boolean = import.isCard

    override fun save(import: Import, lines: List<ImportLine>, invoice: Invoice?, today: LocalDate) {

        createPurchases(import, lines.filter { it.action == ImportAction.CREATE }, invoice!!)

        lines.forEach { line ->
            when (line.action) {
                ImportAction.LINK -> link(import, line, invoice, today)
                ImportAction.LAUNCH_RECURRING ->
                    launch(import, line, recurringMovementRepository.findByExternalId(line.link!!.externalId)!!, invoice, today)
                ImportAction.CREATE_RECURRING -> createRecurring(import, line, invoice, today)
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

    override fun blockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker> =
        undoBlockers.find(import, lines, reimbursementMovement)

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

    private fun createPurchases(import: Import, lines: List<ImportLine>, invoice: Invoice) {

        val purchases = lines.map { line ->
            CardPurchase(
                name = line.name,
                purchasedOn = line.postedOn,
                value = line.value.negate(),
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

    private fun link(import: Import, line: ImportLine, invoice: Invoice, today: LocalDate) {

        val link = line.link!!

        if (link.kind == ImportCandidateKind.PURCHASE) {

            val purchase = cardPurchaseRepository.findByExternalId(link.externalId)!!

            line.previousValue = purchase.value.takeIf { it.compareTo(line.absoluteValue) != 0 }

            if (line.previousValue != null) {
                purchase.value = line.absoluteValue
                cardPurchaseService.update(purchase)
            }

            return
        }

        val movement = movementRepository.findByExternalId(link.externalId)!!

        movementSettlement.settle(line, movement, payment(import, line, invoice), today)
    }

    private fun createRecurring(import: Import, line: ImportLine, invoice: Invoice, today: LocalDate) {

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

        launch(import, line, recurring, invoice, today)
    }

    private fun launch(
        import: Import,
        line: ImportLine,
        recurring: RecurringMovement,
        invoice: Invoice,
        today: LocalDate
    ) {

        val movement = recurringLaunchService.launchExtra(recurring, import.financialPeriod, 1, null).launched.single().movement

        line.createdMovementId = movement.id

        movementSettlement.adjustValueAndPay(line, movement, payment(import, line, invoice), today)
    }

    private fun payment(import: Import, line: ImportLine, invoice: Invoice) =
        Payment(wallet = null, paidOn = line.postedOn, card = import.card, invoice = invoice)

    private fun undoCreate(lines: List<ImportLine>) {

        cardPurchaseService.deleteAll(cardPurchaseRepository.findByIds(lines.map { it.createdPurchaseId!! }))

        lines.forEach { it.createdPurchaseId = null }
    }

    private fun undoLink(line: ImportLine) {

        val link = line.link!!

        if (link.kind != ImportCandidateKind.PURCHASE) {
            movementSettlement.revert(line, movementRepository.findByExternalId(link.externalId)!!)
            return
        }

        val purchase = cardPurchaseRepository.findByExternalId(link.externalId)!!

        line.previousValue?.let {
            purchase.value = it
            cardPurchaseService.update(purchase)
        }

        line.previousValue = null
        line.previousEstimated = false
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
}
