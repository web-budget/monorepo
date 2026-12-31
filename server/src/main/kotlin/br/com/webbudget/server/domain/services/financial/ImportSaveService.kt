package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportBlocker
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSave
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_OPEN
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_UNDO_BLOCKED
import br.com.webbudget.server.domain.validators.OnSaveValidation
import br.com.webbudget.server.domain.validators.OnUndoValidation
import br.com.webbudget.server.domain.validators.financial.ImportSaveValidator
import br.com.webbudget.server.domain.validators.financial.ImportUndoValidator
import br.com.webbudget.server.infrastructure.repository.financial.ImportLineRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportLineWriteRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportNameMemoryRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportRepository
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.LocalDateTime

@Service
@Transactional(readOnly = true)
class ImportSaveService(
    private val ofxReader: OfxReader,
    private val importRepository: ImportRepository,
    private val importLineRepository: ImportLineRepository,
    private val importLineWriteRepository: ImportLineWriteRepository,
    private val importNameMemoryRepository: ImportNameMemoryRepository,
    private val invoiceRepository: InvoiceRepository,
    private val movementRepository: MovementRepository,
    private val savers: List<ImportSaver>,
    @OnSaveValidation
    private val saveValidators: List<ImportSaveValidator>,
    @OnUndoValidation
    private val undoValidators: List<ImportUndoValidator>
) {

    @Transactional
    fun save(import: Import, today: LocalDate): Import {

        val lines = importLineRepository.findAll(import)

        val invoice = import.card?.let { invoiceRepository.findByCardAndFinancialPeriod(it.id, import.financialPeriod.id) }

        saveValidators.forEach { it.validate(ImportSave(import, lines, invoice)) }

        saverOf(import).save(import, lines, invoice, today)

        importLineWriteRepository.updateResults(lines)
        importNameMemoryRepository.saveAll(lines.filter { remembered(it) }.map { toMemory(import, it) })

        import.status = Import.Status.SAVED
        import.savedOn = LocalDateTime.now()

        return importRepository.update(import)
    }

    @Transactional
    fun undo(import: Import): Import {

        undoValidators.forEach { it.validate(import) }

        val lines = importLineRepository.findAll(import)

        val blockers = undoBlockers(import, lines, reimbursementMovementOf(import))

        if (blockers.isNotEmpty()) {
            throw DomainException.conflict(
                parameters = mapOf(
                    "blockers" to blockers.map {
                        mapOf(
                            "reason" to it.reason,
                            "position" to it.position,
                            "name" to it.name,
                            "compartment" to it.compartment,
                            "value" to it.value
                        )
                    }
                ),
                message = "The import cannot be undone",
                error = IMPORT_UNDO_BLOCKED
            )
        }

        saverOf(import).undo(import, lines)

        importLineWriteRepository.updateResults(lines)

        import.status = Import.Status.UNDONE
        import.undoneOn = LocalDateTime.now()

        return importRepository.update(import)
    }

    fun undoBlockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker> {

        val periodBlockers = if (import.financialPeriod.isOpen()) emptyList() else listOf(ImportBlocker(FINANCIAL_PERIOD_NOT_OPEN))

        return periodBlockers + saverOf(import).blockers(import, lines, reimbursementMovement)
    }

    fun countUndoableByFinancialPeriod(financialPeriodId: Long): Int =
        importRepository.findSavedByFinancialPeriod(financialPeriodId).count { hasEffectToUndo(it) }

    private fun hasEffectToUndo(import: Import): Boolean {

        val lines = importLineRepository.findAll(import)

        val changedSomething = lines.any { it.changedSomething() } || import.reimbursement?.movementId != null

        return changedSomething && undoBlockers(import, lines, reimbursementMovementOf(import)).isEmpty()
    }

    private fun reimbursementMovementOf(import: Import): Movement? =
        import.reimbursement?.movementId?.let { movementRepository.findById(it) }

    private fun saverOf(import: Import): ImportSaver = savers.first { it.supports(import) }

    private fun remembered(line: ImportLine): Boolean =
        !line.alreadyImported &&
            !line.alreadyRegistered &&
            !(line.isCredit && (line.import.isCard || line.action == ImportAction.IGNORE)) &&
            !(line.action == ImportAction.IGNORE && line.ignoreReason in PAIR_REASONS)

    private fun toMemory(import: Import, line: ImportLine): ImportNameMemory {

        val ofxName = ofxReader.deriveName(line.description, import.expectedFileType)

        return ImportNameMemory(
            target = import.target,
            normalizedName = ImportNameMemory.normalize(ofxName),
            action = line.action,
            costCenter = line.costCenter,
            classification = line.classification,
            wallet = line.targetWallet,
            compartment = if (line.action == ImportAction.COMPARTMENT) line.targetCompartment else null,
            recurringId = when (line.action) {
                ImportAction.LINK -> line.link?.recurringId
                ImportAction.LAUNCH_RECURRING -> line.link?.id
                ImportAction.CREATE_RECURRING -> line.createdRecurringId
                else -> null
            },
            displayName = line.name.takeIf { it != ofxName.take(OfxReader.NAME_MAX_LENGTH) }
        )
    }

    companion object {
        private val PAIR_REASONS = setOf(ImportLine.IOF_PAIR, ImportLine.REFUND_PAIR)
    }
}
