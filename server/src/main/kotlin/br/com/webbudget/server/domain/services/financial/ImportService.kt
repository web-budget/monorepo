package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ClassificationReference
import br.com.webbudget.server.domain.entities.financial.CostCenterReference
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportLineChange
import br.com.webbudget.server.domain.entities.financial.ImportLineUpdate
import br.com.webbudget.server.domain.entities.financial.ImportLinkReference
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportReimbursement
import br.com.webbudget.server.domain.entities.financial.ImportReimbursementChange
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_LINK_NOT_AVAILABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_NOT_DISCARDABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_REIMBURSEMENT_VALUE_MISMATCH
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import br.com.webbudget.server.domain.validators.financial.ImportLineValidator
import br.com.webbudget.server.domain.validators.financial.ImportReimbursementValidator
import br.com.webbudget.server.domain.validators.financial.ImportValidator
import br.com.webbudget.server.infrastructure.repository.financial.ImportCandidateRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportLineRepository
import br.com.webbudget.server.infrastructure.repository.financial.ImportRepository
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

class ImportRequested(
    val importId: Long,
    val content: ByteArray
)

private class PropagatedFields(
    val name: String,
    val costCenter: CostCenterReference?,
    val classification: ClassificationReference?
)

@Service
@Transactional(readOnly = true)
class ImportService(
    private val importRepository: ImportRepository,
    private val importLineRepository: ImportLineRepository,
    private val importCandidateRepository: ImportCandidateRepository,
    private val eventPublisher: ApplicationEventPublisher,
    private val ofxReader: OfxReader,
    @OnCreateValidation
    private val creationValidators: List<ImportValidator>,
    @OnUpdateValidation
    private val lineValidators: List<ImportLineValidator>,
    @OnUpdateValidation
    private val reimbursementValidators: List<ImportReimbursementValidator>,
    @OnDeleteValidation
    private val reimbursementRemovalValidators: List<ImportReimbursementValidator>
) {

    @Transactional
    fun create(import: Import, content: ByteArray): UUID {

        creationValidators.forEach { it.validate(import) }

        val created = importRepository.insert(import)

        eventPublisher.publishEvent(ImportRequested(created.id!!, content))

        return created.externalId!!
    }

    @Transactional
    fun discard(import: Import) {

        if (import.status == Import.Status.SAVED || import.status == Import.Status.UNDONE) {
            throw DomainException.conflict(message = "A saved import cannot be discarded", error = IMPORT_NOT_DISCARDABLE)
        }

        importRepository.delete(import)
    }

    @Transactional
    fun saveReimbursement(import: Import, reimbursement: ImportReimbursement): Import {

        reimbursementValidators.forEach { it.validate(ImportReimbursementChange(import, reimbursement)) }

        import.reimbursement = reimbursement

        return importRepository.update(import)
    }

    @Transactional
    fun removeReimbursement(import: Import): Import {

        reimbursementRemovalValidators.forEach { it.validate(ImportReimbursementChange(import, null)) }

        import.reimbursement = null

        return importRepository.update(import)
    }

    @Transactional
    fun updateLine(import: Import, line: ImportLine, change: ImportLineChange): ImportLineUpdate {

        val before = PropagatedFields(line.name, line.costCenter, line.classification)

        apply(line, change) { usedTargets(import, line) }

        val saved = saveLine(import, line)

        return ImportLineUpdate(saved, propagate(import, saved, before))
    }

    @Transactional
    fun updateLines(import: Import, lines: List<ImportLine>, change: ImportLineChange) {

        lines.forEach { line -> apply(line, change) { usedTargets(import, line) } }

        val refusals = lines.mapNotNull { line -> refusalOf(line)?.let { refusal -> line to refusal } }

        if (refusals.isNotEmpty()) {
            val first = refusals.first().second

            throw DomainException(
                "Some lines of the batch were refused",
                first.error,
                mapOf("lines" to refusals.map { (line, _) -> line.externalId }),
                first.status
            )
        }

        lines.forEach { line -> refreshDerivedFields(line) }

        importLineRepository.updateAll(lines)
        importRepository.touch(import.id!!)
    }

    fun candidates(import: Import, line: ImportLine): List<ImportCandidate> {

        if (line.action == ImportAction.COMPARTMENT) {
            return importCandidateRepository.findCompartments(import.wallet!!.id)
        }

        val used = usedTargets(import, line)

        return pool(import, line).filter { candidate -> (candidate.kind to candidate.id) !in used }
    }

    private fun propagate(import: Import, edited: ImportLine, before: PropagatedFields): Int {

        val name = edited.name.takeIf { it != before.name }
        val costCenter = edited.costCenter?.takeIf { it.id != before.costCenter?.id }
        val classification = edited.classification?.takeIf { it.id != before.classification?.id }

        if (name == null && costCenter == null && classification == null) {
            return 0
        }

        val key = establishmentKey(import, edited)

        val received = importLineRepository.findAll(import)
            .filter { other -> sharesEstablishment(import, other, edited, key) }
            .filter { other -> receive(import, other, name, costCenter, classification) }

        if (received.isNotEmpty()) {
            received.forEach { line ->
                lineValidators.forEach { it.validate(line) }
                refreshDerivedFields(line)
            }
            importLineRepository.updateAll(received)
            importRepository.touch(import.id!!)
        }

        return received.size
    }

    private fun receive(
        import: Import,
        line: ImportLine,
        name: String?,
        costCenter: CostCenterReference?,
        classification: ClassificationReference?
    ): Boolean {

        val receivedName = name?.takeIf {
            it != line.name && (line.fromMemory || line.name == defaultName(import, line))
        }
        val receivedCostCenter = costCenter?.takeIf {
            it.id != line.costCenter?.id && (line.fromMemory || line.costCenter == null)
        }
        val receivedClassification = classification?.takeIf {
            it.id != line.classification?.id && (line.fromMemory || line.classification == null)
        }

        if (receivedName == null && receivedCostCenter == null && receivedClassification == null) {
            return false
        }

        receivedName?.let { line.name = it }
        receivedCostCenter?.let { line.costCenter = it }
        receivedClassification?.let { line.classification = it }

        return true
    }

    private fun sharesEstablishment(import: Import, other: ImportLine, edited: ImportLine, key: String): Boolean =
        other.id != edited.id &&
            other.action == edited.action &&
            other.action != ImportAction.IGNORE &&
            other.link == null &&
            other.isCredit == edited.isCredit &&
            establishmentKey(import, other) == key

    private fun establishmentKey(import: Import, line: ImportLine): String =
        ImportNameMemory.normalize(ofxReader.deriveName(line.description, import.expectedFileType))

    private fun defaultName(import: Import, line: ImportLine): String =
        ofxReader.deriveName(line.description, import.expectedFileType).take(OfxReader.NAME_MAX_LENGTH)

    private fun refusalOf(line: ImportLine): DomainException? = try {
        lineValidators.forEach { it.validate(line) }
        null
    } catch (exception: DomainException) {
        exception
    }

    private fun saveLine(import: Import, line: ImportLine): ImportLine {

        lineValidators.forEach { it.validate(line) }

        return persistLine(import, line)
    }

    private fun refreshDerivedFields(line: ImportLine) {
        line.fromMemory = false
        line.refreshDifferentValue()
    }

    private fun persistLine(import: Import, line: ImportLine): ImportLine {

        refreshDerivedFields(line)

        importLineRepository.update(line)
        importRepository.touch(import.id!!)

        return line
    }

    private fun apply(line: ImportLine, change: ImportLineChange, used: () -> Set<Pair<ImportCandidateKind, Long>>) {

        if (change.action != null && change.action != line.action) {
            line.clearAction()
            line.action = change.action
        }

        change.name?.let { line.name = it }
        change.costCenter?.let { line.costCenter = it }
        change.classification?.let { line.classification = it }
        change.wallet?.let { line.targetWallet = it }
        change.compartment?.let { line.targetCompartment = it }
        change.installment?.let { line.installment = it }
        change.installments?.let { line.installments = it }

        if (change.openEnded && line.action == ImportAction.CREATE_RECURRING) {
            line.installment = null
            line.installments = null
        }

        if (line.action == ImportAction.COMPARTMENT) {
            line.costCenter = null
            line.classification = null
        }

        change.link?.let { reference ->
            val taken = used()

            line.link = pool(line.import, line).firstOrNull { candidate ->
                candidate.kind == reference.kind &&
                    candidate.externalId == reference.externalId &&
                    (candidate.kind to candidate.id) !in taken
            } ?: throw linkRefusal(line, reference)
        }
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
