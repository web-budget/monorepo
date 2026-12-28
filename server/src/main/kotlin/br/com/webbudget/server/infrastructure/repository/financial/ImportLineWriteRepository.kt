package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.infrastructure.repository.ROWS_PER_STATEMENT
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.insertRows
import br.com.webbudget.server.infrastructure.repository.typedValue
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class ImportLineWriteRepository(
    private val dsl: DSLContext
) {

    fun insertAll(importLines: List<ImportLine>) {

        val now = LocalDateTime.now()

        importLines.chunked(ROWS_PER_STATEMENT).forEach { chunk ->

            val externalIds = chunk.associateBy { UUID.randomUUID() }
            val rows = externalIds.map { (externalId, line) -> insertionValues(line, externalId, now) }

            dsl.insertRows(IMPORT_LINES, rows)
                .returning()
                .fetch()
                .forEach { record ->
                    externalIds.getValue(record.externalId!!)
                        .restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
                }
        }
    }

    private fun insertionValues(line: ImportLine, externalId: UUID, now: LocalDateTime): Map<Field<*>, Any?> = linkedMapOf(
        IMPORT_LINES.EXTERNAL_ID to externalId,
        IMPORT_LINES.VERSION to 0.toShort(),
        IMPORT_LINES.CREATED_ON to now,
        IMPORT_LINES.ID_IMPORT to line.import.id,
        IMPORT_LINES.POSITION to line.position,
        IMPORT_LINES.POSTED_ON to line.postedOn,
        IMPORT_LINES.VALUE to line.value,
        IMPORT_LINES.FIT_ID to line.fitId,
        IMPORT_LINES.DESCRIPTION to line.description,
        IMPORT_LINES.KIND to line.kind.name,
        IMPORT_LINES.NAME to line.name,
        IMPORT_LINES.INSTALLMENT to line.installment,
        IMPORT_LINES.INSTALLMENTS to line.installments,
        IMPORT_LINES.ACTION to line.action.name,
        IMPORT_LINES.ALREADY_IMPORTED to line.alreadyImported,
        IMPORT_LINES.ALREADY_REGISTERED to line.alreadyRegistered,
        IMPORT_LINES.FROM_MEMORY to line.fromMemory,
        IMPORT_LINES.DIFFERENT_VALUE to line.differentValue,
        IMPORT_LINES.ID_COST_CENTER to line.costCenter?.id,
        IMPORT_LINES.ID_CLASSIFICATION to line.classification?.id,
        IMPORT_LINES.ID_TARGET_WALLET to line.targetWallet?.id,
        IMPORT_LINES.ID_TARGET_COMPARTMENT to line.targetCompartment?.id,
        IMPORT_LINES.ID_TARGET_MOVEMENT to line.link.idOf(ImportCandidateKind.MOVEMENT),
        IMPORT_LINES.ID_TARGET_PURCHASE to line.link.idOf(ImportCandidateKind.PURCHASE),
        IMPORT_LINES.ID_TARGET_TRANSFER to line.link.idOf(ImportCandidateKind.TRANSFER),
        IMPORT_LINES.ID_TARGET_RECURRING to line.link.idOf(ImportCandidateKind.RECURRING),
        IMPORT_LINES.IGNORE_REASON to line.ignoreReason,
        IMPORT_LINES.IGNORE_REASON_ON to line.ignoreReasonOn
    )

    fun update(line: ImportLine): ImportLine {

        val record = dsl.update(IMPORT_LINES)
            .set(IMPORT_LINES.NAME, line.name)
            .set(IMPORT_LINES.INSTALLMENT, line.installment)
            .set(IMPORT_LINES.INSTALLMENTS, line.installments)
            .set(IMPORT_LINES.ACTION, line.action.name)
            .set(IMPORT_LINES.FROM_MEMORY, line.fromMemory)
            .set(IMPORT_LINES.DIFFERENT_VALUE, line.differentValue)
            .set(IMPORT_LINES.ID_COST_CENTER, line.costCenter?.id)
            .set(IMPORT_LINES.ID_CLASSIFICATION, line.classification?.id)
            .set(IMPORT_LINES.ID_TARGET_WALLET, line.targetWallet?.id)
            .set(IMPORT_LINES.ID_TARGET_COMPARTMENT, line.targetCompartment?.id)
            .set(IMPORT_LINES.ID_TARGET_MOVEMENT, line.link.idOf(ImportCandidateKind.MOVEMENT))
            .set(IMPORT_LINES.ID_TARGET_PURCHASE, line.link.idOf(ImportCandidateKind.PURCHASE))
            .set(IMPORT_LINES.ID_TARGET_TRANSFER, line.link.idOf(ImportCandidateKind.TRANSFER))
            .set(IMPORT_LINES.ID_TARGET_RECURRING, line.link.idOf(ImportCandidateKind.RECURRING))
            .set(IMPORT_LINES.VERSION, IMPORT_LINES.VERSION.plus(1))
            .set(IMPORT_LINES.LAST_UPDATE, LocalDateTime.now())
            .where(IMPORT_LINES.ID.eq(line.id))
            .and(IMPORT_LINES.VERSION.eq(line.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        line.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return line
    }

    fun updateAll(lines: List<ImportLine>) {

        val now = LocalDateTime.now()

        val template = dsl.update(IMPORT_LINES)
            .set(IMPORT_LINES.NAME, DSL.param(NAME_PARAMETER, IMPORT_LINES.NAME.dataType))
            .set(IMPORT_LINES.INSTALLMENT, DSL.param(INSTALLMENT_PARAMETER, IMPORT_LINES.INSTALLMENT.dataType))
            .set(IMPORT_LINES.INSTALLMENTS, DSL.param(INSTALLMENTS_PARAMETER, IMPORT_LINES.INSTALLMENTS.dataType))
            .set(IMPORT_LINES.ACTION, DSL.param(ACTION_PARAMETER, IMPORT_LINES.ACTION.dataType))
            .set(IMPORT_LINES.FROM_MEMORY, DSL.param(FROM_MEMORY_PARAMETER, IMPORT_LINES.FROM_MEMORY.dataType))
            .set(IMPORT_LINES.DIFFERENT_VALUE, DSL.param(DIFFERENT_VALUE_PARAMETER, IMPORT_LINES.DIFFERENT_VALUE.dataType))
            .set(IMPORT_LINES.ID_COST_CENTER, DSL.param(COST_CENTER_PARAMETER, IMPORT_LINES.ID_COST_CENTER.dataType))
            .set(IMPORT_LINES.ID_CLASSIFICATION, DSL.param(CLASSIFICATION_PARAMETER, IMPORT_LINES.ID_CLASSIFICATION.dataType))
            .set(IMPORT_LINES.ID_TARGET_WALLET, DSL.param(TARGET_WALLET_PARAMETER, IMPORT_LINES.ID_TARGET_WALLET.dataType))
            .set(IMPORT_LINES.ID_TARGET_COMPARTMENT, DSL.param(TARGET_COMPARTMENT_PARAMETER, IMPORT_LINES.ID_TARGET_COMPARTMENT.dataType))
            .set(IMPORT_LINES.ID_TARGET_MOVEMENT, DSL.param(TARGET_MOVEMENT_PARAMETER, IMPORT_LINES.ID_TARGET_MOVEMENT.dataType))
            .set(IMPORT_LINES.ID_TARGET_PURCHASE, DSL.param(TARGET_PURCHASE_PARAMETER, IMPORT_LINES.ID_TARGET_PURCHASE.dataType))
            .set(IMPORT_LINES.ID_TARGET_TRANSFER, DSL.param(TARGET_TRANSFER_PARAMETER, IMPORT_LINES.ID_TARGET_TRANSFER.dataType))
            .set(IMPORT_LINES.ID_TARGET_RECURRING, DSL.param(TARGET_RECURRING_PARAMETER, IMPORT_LINES.ID_TARGET_RECURRING.dataType))
            .set(IMPORT_LINES.VERSION, DSL.param(NEXT_VERSION_PARAMETER, IMPORT_LINES.VERSION.dataType))
            .set(IMPORT_LINES.LAST_UPDATE, DSL.param(LAST_UPDATE_PARAMETER, IMPORT_LINES.LAST_UPDATE.dataType))
            .where(IMPORT_LINES.ID.eq(DSL.param(ID_PARAMETER, IMPORT_LINES.ID.dataType)))
            .and(IMPORT_LINES.VERSION.eq(DSL.param(CURRENT_VERSION_PARAMETER, IMPORT_LINES.VERSION.dataType)))

        val bindings = lines.map { line ->
            mapOf(
                NAME_PARAMETER to line.name,
                INSTALLMENT_PARAMETER to line.installment,
                INSTALLMENTS_PARAMETER to line.installments,
                ACTION_PARAMETER to line.action.name,
                FROM_MEMORY_PARAMETER to line.fromMemory,
                DIFFERENT_VALUE_PARAMETER to line.differentValue,
                COST_CENTER_PARAMETER to line.costCenter?.id,
                CLASSIFICATION_PARAMETER to line.classification?.id,
                TARGET_WALLET_PARAMETER to line.targetWallet?.id,
                TARGET_COMPARTMENT_PARAMETER to line.targetCompartment?.id,
                TARGET_MOVEMENT_PARAMETER to line.link.idOf(ImportCandidateKind.MOVEMENT),
                TARGET_PURCHASE_PARAMETER to line.link.idOf(ImportCandidateKind.PURCHASE),
                TARGET_TRANSFER_PARAMETER to line.link.idOf(ImportCandidateKind.TRANSFER),
                TARGET_RECURRING_PARAMETER to line.link.idOf(ImportCandidateKind.RECURRING),
                NEXT_VERSION_PARAMETER to (line.version!! + 1).toShort(),
                LAST_UPDATE_PARAMETER to now,
                ID_PARAMETER to line.id,
                CURRENT_VERSION_PARAMETER to line.version
            )
        }

        val counts = dsl.batch(template).bind(*bindings.toTypedArray()).execute()

        if (counts.any { count -> count != 1 }) {
            throw concurrentUpdate()
        }

        lines.forEach { line ->
            line.restore(line.id, line.externalId, (line.version!! + 1).toShort(), line.createdOn, now)
        }
    }

    fun updateResults(importLines: List<ImportLine>) {

        importLines.chunked(ROWS_PER_STATEMENT).forEach { chunk ->

            val rows = chunk.map { line ->
                DSL.row(resultValues(line).map { (field, value) -> typedValue(field, value) })
            }

            val columns = resultValues(chunk.first()).keys.map { it.name }
            val results = DSL.values(*rows.toTypedArray()).`as`("results", *columns.toTypedArray())
            val assigned = resultValues(chunk.first()).keys.drop(1)

            dsl.update(IMPORT_LINES)
                .set(assigned.associateWith { results.field(it.name, it.dataType) })
                .from(results)
                .where(IMPORT_LINES.ID.eq(results.field(IMPORT_LINES.ID.name, IMPORT_LINES.ID.dataType)))
                .execute()
        }
    }

    private fun resultValues(line: ImportLine): Map<Field<*>, Any?> = linkedMapOf(
        IMPORT_LINES.ID to line.id,
        IMPORT_LINES.ID_CREATED_MOVEMENT to line.createdMovementId,
        IMPORT_LINES.ID_CREATED_PURCHASE to line.createdPurchaseId,
        IMPORT_LINES.ID_CREATED_TRANSFER to line.createdTransferId,
        IMPORT_LINES.ID_CREATED_RECURRING to line.createdRecurringId,
        IMPORT_LINES.ID_CREATED_COMPARTMENT_MOVEMENT to line.createdCompartmentMovementId,
        IMPORT_LINES.COMPARTMENT_NAME to line.compartmentName,
        IMPORT_LINES.PREVIOUS_VALUE to line.previousValue,
        IMPORT_LINES.PREVIOUS_ESTIMATED to line.previousEstimated
    )

    private fun ImportCandidate?.idOf(kind: ImportCandidateKind): Long? =
        this?.takeIf { it.kind == kind }?.id

    companion object {
        private const val NAME_PARAMETER = "name"
        private const val INSTALLMENT_PARAMETER = "installment"
        private const val INSTALLMENTS_PARAMETER = "installments"
        private const val ACTION_PARAMETER = "action"
        private const val FROM_MEMORY_PARAMETER = "fromMemory"
        private const val DIFFERENT_VALUE_PARAMETER = "differentValue"
        private const val COST_CENTER_PARAMETER = "costCenter"
        private const val CLASSIFICATION_PARAMETER = "classification"
        private const val TARGET_WALLET_PARAMETER = "targetWallet"
        private const val TARGET_COMPARTMENT_PARAMETER = "targetCompartment"
        private const val TARGET_MOVEMENT_PARAMETER = "targetMovement"
        private const val TARGET_PURCHASE_PARAMETER = "targetPurchase"
        private const val TARGET_TRANSFER_PARAMETER = "targetTransfer"
        private const val TARGET_RECURRING_PARAMETER = "targetRecurring"
        private const val NEXT_VERSION_PARAMETER = "nextVersion"
        private const val LAST_UPDATE_PARAMETER = "lastUpdate"
        private const val ID_PARAMETER = "id"
        private const val CURRENT_VERSION_PARAMETER = "currentVersion"
    }
}
