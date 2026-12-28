package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.CompartmentMovement
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportBlocker
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.entities.financial.Transfer
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INSUFFICIENT_COMPARTMENT_BALANCE
import br.com.webbudget.server.infrastructure.repository.financial.CompartmentMovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.TransferRepository
import br.com.webbudget.server.infrastructure.repository.financial.WalletEntryRepository
import org.springframework.stereotype.Component
import java.time.LocalDate

@Component
class WalletImportSaver(
    private val movementService: MovementService,
    private val movementRepository: MovementRepository,
    private val transferService: TransferService,
    private val transferRepository: TransferRepository,
    private val compartmentMovementService: CompartmentMovementService,
    private val compartmentMovementRepository: CompartmentMovementRepository,
    private val movementReferenceRepository: MovementReferenceRepository,
    private val walletEntryRepository: WalletEntryRepository,
    private val movementSettlement: ImportMovementSettlement
) : ImportSaver {

    override fun supports(import: Import): Boolean = !import.isCard

    override fun save(import: Import, lines: List<ImportLine>, invoice: Invoice?, today: LocalDate) {
        lines.forEach { line ->
            when (line.action) {
                ImportAction.CREATE -> create(import, line, today)
                ImportAction.LINK -> link(import, line, today)
                ImportAction.INVOICE_PAYMENT -> pay(import, line, findMovement(line), today)
                ImportAction.TRANSFER -> transfer(import, line)
                ImportAction.COMPARTMENT -> moveToCompartment(import, line)
                else -> Unit
            }
        }
    }

    override fun undo(import: Import, lines: List<ImportLine>) {

        val compartmentLines = lines.filter { it.action == ImportAction.COMPARTMENT }

        if (compartmentLines.isNotEmpty()) {
            walletEntryRepository.lockWallets(listOf(import.wallet!!.id))
            compartmentMovementRepository.deleteAll(compartmentLines.map { it.createdCompartmentMovementId!! })
            compartmentLines.sortedByDescending { it.value }.forEach { undoCompartment(import, it) }
        }

        val records = findRecords(lines)

        val created = mutableListOf<Movement>()

        lines.asReversed().forEach { line ->
            when (line.action) {
                ImportAction.CREATE -> created.add(undoCreate(line, records))
                ImportAction.LINK -> undoLink(line)
                ImportAction.INVOICE_PAYMENT -> movementService.undoPayment(findMovement(line))
                ImportAction.TRANSFER -> transferService.returnTransfer(records.transfers.getValue(line.createdTransferId!!))
                else -> Unit
            }
        }

        movementService.deleteAll(created)
    }

    override fun blockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker> =
        lineBlockers(import, lines) + compartmentBlockers(import, lines)

    private fun lineBlockers(import: Import, lines: List<ImportLine>): List<ImportBlocker> {

        val records = findRecords(lines)

        return lines.mapNotNull { line ->

            val reason = when (line.action) {
                ImportAction.CREATE -> createBlocker(import, line, records)
                ImportAction.LINK, ImportAction.INVOICE_PAYMENT -> linkBlocker(import, line, records)
                ImportAction.TRANSFER -> transferBlocker(line, records)
                else -> null
            }

            reason?.let { ImportBlocker(it, line.position, line.name) }
        }
    }

    private fun findRecords(lines: List<ImportLine>): WalletImportRecords {

        val movementIds = lines.mapNotNull { line ->
            when (line.action) {
                ImportAction.CREATE -> line.createdMovementId
                ImportAction.LINK, ImportAction.INVOICE_PAYMENT -> line.link?.takeIf { it.kind == ImportCandidateKind.MOVEMENT }?.id
                else -> null
            }
        }

        return WalletImportRecords(
            movements = movementRepository.findByIds(movementIds).associateBy { it.id!! },
            transfers = transferRepository.findByIds(lines.mapNotNull { it.createdTransferId }).associateBy { it.id!! }
        )
    }

    private fun create(import: Import, line: ImportLine, today: LocalDate) {

        val movement = Movement(
            name = line.name,
            type = if (line.isCredit) Movement.Type.INCOME else Movement.Type.EXPENSE,
            value = line.absoluteValue,
            dueDate = line.postedOn,
            classification = line.classification!!,
            costCenter = line.costCenter!!,
            financialPeriod = import.financialPeriod
        )

        movementService.create(movement, payment(import, line), today)

        line.createdMovementId = movement.id
    }

    private fun link(import: Import, line: ImportLine, today: LocalDate) {

        if (line.link!!.kind == ImportCandidateKind.TRANSFER) {
            return
        }

        movementSettlement.settle(line, findMovement(line), payment(import, line), today)
    }

    private fun pay(import: Import, line: ImportLine, movement: Movement, today: LocalDate) {
        movementService.pay(movement, payment(import, line), today)
    }

    private fun transfer(import: Import, line: ImportLine) {

        val transfer = Transfer(
            fromWallet = import.wallet!!,
            toWallet = line.targetWallet!!,
            value = line.absoluteValue,
            description = line.description
        )

        transferService.transfer(transfer)

        line.createdTransferId = transfer.id
    }

    private fun moveToCompartment(import: Import, line: ImportLine) {

        val compartment = movementReferenceRepository.findCompartment(import.wallet!!.externalId, line.targetCompartment!!.externalId)!!

        val movement = CompartmentMovement(
            compartment = compartment,
            direction = if (line.isCredit) CompartmentMovement.Direction.WITHDRAWAL else CompartmentMovement.Direction.DEPOSIT,
            value = line.absoluteValue
        )

        compartmentMovementService.move(movement)

        line.createdCompartmentMovementId = movement.id
        line.compartmentName = compartment.name
    }

    private fun undoCompartment(import: Import, line: ImportLine) {

        val compartment = line.targetCompartment!!

        compartmentMovementRepository.applyBalanceDelta(compartment.id, line.value)
            ?: throw DomainException(
                "The compartment does not have enough balance to undo the import",
                INSUFFICIENT_COMPARTMENT_BALANCE,
                mapOf("balance" to compartmentMovementRepository.findBalance(compartment.id))
            )

        walletEntryRepository.applyBalanceDelta(import.wallet!!.id, line.value.negate())

        line.createdCompartmentMovementId = null
    }

    private fun compartmentBlockers(import: Import, lines: List<ImportLine>): List<ImportBlocker> {

        val compartmentLines = lines.filter { it.action == ImportAction.COMPARTMENT }

        if (compartmentLines.isEmpty()) {
            return emptyList()
        }

        val inactiveWallet = if (import.wallet!!.active) emptyList() else listOf(ImportBlocker(WALLET_INACTIVE))

        val deleted = compartmentLines.filter { it.createdCompartmentMovementId == null }
            .map { it.compartmentName.orEmpty() }
            .distinct()
            .map { ImportBlocker(COMPARTMENT_DELETED, compartment = it) }

        val negative = compartmentLines.filter { it.createdCompartmentMovementId != null }
            .groupBy { it.targetCompartment!!.id }
            .values
            .mapNotNull { group ->
                val compartment = group.first().targetCompartment!!
                val resulting = group.fold(compartment.balance) { total, line -> total.add(line.value) }
                ImportBlocker(COMPARTMENT_NEGATIVE, compartment = compartment.name, value = resulting)
                    .takeIf { resulting.signum() < 0 }
            }

        return inactiveWallet + deleted + negative
    }

    private fun undoCreate(line: ImportLine, records: WalletImportRecords): Movement {

        val movement = movementService.undoPayment(records.movements.getValue(line.createdMovementId!!))

        line.createdMovementId = null

        return movement
    }

    private fun undoLink(line: ImportLine) {

        if (line.link!!.kind == ImportCandidateKind.TRANSFER) {
            return
        }

        movementSettlement.revert(line, findMovement(line))
    }

    private fun createBlocker(import: Import, line: ImportLine, records: WalletImportRecords): String? {

        val movement = records.movements[line.createdMovementId]

        return when {
            !isPaidByImport(movement, import, line) -> CREATED_CHANGED
            movement!!.financialPeriod.id != import.financialPeriod.id && !movement.financialPeriod.isOpen() -> CREATED_PERIOD_CLOSED
            else -> null
        }
    }

    private fun linkBlocker(import: Import, line: ImportLine, records: WalletImportRecords): String? {

        if (line.link?.kind == ImportCandidateKind.TRANSFER) {
            return null
        }

        val movement = records.movements[line.link?.id]

        return when {
            !isPaidByImport(movement, import, line) -> LINK_CHANGED
            !movement!!.financialPeriod.isOpen() -> LINKED_PERIOD_CLOSED
            else -> null
        }
    }

    private fun transferBlocker(line: ImportLine, records: WalletImportRecords): String? {

        val transfer = records.transfers[line.createdTransferId]

        return when {
            transfer == null || transfer.returned -> TRANSFER_CHANGED
            !transfer.fromWallet.active || !transfer.toWallet.active -> TRANSFER_WALLET_INACTIVE
            else -> null
        }
    }

    private fun isPaidByImport(movement: Movement?, import: Import, line: ImportLine): Boolean {

        val payment = movement?.payment ?: return false
        val settled = if (line.action == ImportAction.INVOICE_PAYMENT) movement.value else line.absoluteValue

        return payment.wallet?.id == import.wallet!!.id && line.isSettledBy(payment, settled)
    }

    private fun findMovement(line: ImportLine): Movement = movementRepository.findByExternalId(line.link!!.externalId)!!

    private fun payment(import: Import, line: ImportLine) = Payment(wallet = import.wallet, paidOn = line.postedOn)

    private class WalletImportRecords(
        val movements: Map<Long, Movement>,
        val transfers: Map<Long, Transfer>
    )

    companion object {
        const val CREATED_CHANGED = "created-movement-changed"
        const val LINK_CHANGED = "linked-entry-changed"
        const val LINKED_PERIOD_CLOSED = "linked-period-not-open"
        const val CREATED_PERIOD_CLOSED = "created-period-not-open"
        const val TRANSFER_CHANGED = "created-transfer-changed"
        const val TRANSFER_WALLET_INACTIVE = "created-transfer-wallet-inactive"
        const val COMPARTMENT_DELETED = "created-compartment-deleted"
        const val COMPARTMENT_NEGATIVE = "compartment-balance-insufficient"
        const val WALLET_INACTIVE = "wallet-inactive"
    }
}
