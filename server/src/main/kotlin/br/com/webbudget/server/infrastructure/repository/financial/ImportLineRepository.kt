package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportCompartment
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.ImportTotals
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.infrastructure.repository.ROWS_PER_STATEMENT
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.insertRows
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.financial.tables.records.ImportLinesRecord
import br.com.webbudget.server.jooq.financial.tables.references.COMPARTMENT_MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.COMPARTMENTS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.Record
import org.jooq.SelectJoinStep
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class ImportLineRepository(
    private val dsl: DSLContext,
    private val importCandidateRepository: ImportCandidateRepository
) {

    private val lines = IMPORT_LINES.`as`("import_lines")
    private val costCenters = COST_CENTERS.`as`("cost_centers")
    private val classifications = CLASSIFICATIONS.`as`("classifications")
    private val targetWallets = WALLETS.`as`("target_wallets")
    private val targetCompartments = COMPARTMENTS.`as`("target_compartments")
    private val createdCompartmentMovements = COMPARTMENT_MOVEMENTS.`as`("created_compartment_movements")

    fun findByExternalId(import: Import, externalId: UUID): ImportLine? = hydrate(
        import,
        selectJoined()
            .where(lines.ID_IMPORT.eq(import.id))
            .and(lines.EXTERNAL_ID.eq(externalId))
            .fetch()
    ).firstOrNull()

    fun findByExternalIds(import: Import, externalIds: Collection<UUID>): List<ImportLine> = hydrate(
        import,
        selectJoined()
            .where(lines.ID_IMPORT.eq(import.id))
            .and(lines.EXTERNAL_ID.`in`(externalIds))
            .fetch()
    )

    fun findAll(import: Import): List<ImportLine> = hydrate(
        import,
        selectJoined()
            .where(lines.ID_IMPORT.eq(import.id))
            .orderBy(lines.POSTED_ON, lines.POSITION)
            .fetch()
    )

    fun findAll(import: Import, criteria: ImportLineCriteria, pageable: Pageable): PagedModel<ImportLine> {

        val condition = DSL.and(lines.ID_IMPORT.eq(import.id), criteria.toCondition())

        val sortable = mapOf(
            "name" to lines.NAME,
            "postedOn" to lines.POSTED_ON,
            "value" to lines.VALUE,
            "action" to lines.ACTION,
            "position" to lines.POSITION
        )

        val records = selectJoined()
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, lines.CREATED_ON, lines.ID, listOf(lines.POSTED_ON.asc(), lines.POSITION.asc())))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()

        val total = dsl.fetchCount(dsl.selectOne().from(lines).joinReferences().where(condition))

        return pagedModelOf(hydrate(import, records), pageable, total.toLong())
    }

    fun totals(importId: Long): ImportTotals {

        val pending = pendingCondition()

        val rows = dsl.select(lines.ACTION, DSL.count(), DSL.count().filterWhere(pending))
            .from(lines)
            .where(lines.ID_IMPORT.eq(importId))
            .groupBy(lines.ACTION)
            .fetch()

        val byAction = rows.associate { row -> ImportAction.valueOf(row.value1()!!) to row.value2()!! }

        return ImportTotals(
            lines = byAction.values.sum(),
            pending = rows.sumOf { row -> row.value3()!! },
            ignored = byAction[ImportAction.IGNORE] ?: 0,
            byAction = byAction
        )
    }

    fun pendingCounts(importIds: Collection<Long>): Map<Long, Int> = dsl
        .select(lines.ID_IMPORT, DSL.count())
        .from(lines)
        .where(lines.ID_IMPORT.`in`(importIds))
        .and(pendingCondition())
        .groupBy(lines.ID_IMPORT)
        .fetch()
        .associate { record -> record.value1()!! to record.value2()!! }

    fun findImportedBefore(import: Import, transactions: List<OfxTransaction>): List<ImportedLine> {

        val card = import.card
        val sameIdentity = lines.FIT_ID.`in`(transactions.map { it.fitId }.toSet())
        val sameLine = if (card != null) sameIdentity.or(lines.POSTED_ON.`in`(transactions.map { it.postedOn }.toSet())) else sameIdentity

        return dsl
            .select(lines.FIT_ID, lines.VALUE, lines.DESCRIPTION, lines.POSTED_ON, lines.NAME, IMPORTS.SAVED_ON)
            .from(lines)
            .join(IMPORTS).on(IMPORTS.ID.eq(lines.ID_IMPORT))
            .where(IMPORTS.STATUS.eq(Import.Status.SAVED.name))
            .and(card?.let { IMPORTS.ID_CARD.eq(it.id) } ?: IMPORTS.ID_WALLET.eq(import.wallet!!.id))
            .and(lines.VALUE.`in`(transactions.map { it.amount }.toSet()))
            .and(sameLine)
            .orderBy(lines.ID)
            .fetch { record ->
                ImportedLine(
                    record.value1()!!,
                    record.value2()!!,
                    record.value3()!!,
                    record.value4()!!,
                    record.value5()!!,
                    record.value6()?.toLocalDate()
                )
            }
    }

    fun findUsedTargets(import: Import, excludingLineId: Long): Set<Pair<ImportCandidateKind, Long>> = dsl
        .select(lines.ID_TARGET_MOVEMENT, lines.ID_TARGET_PURCHASE, lines.ID_TARGET_TRANSFER, lines.ID_TARGET_RECURRING)
        .from(lines)
        .where(lines.ID_IMPORT.eq(import.id))
        .and(lines.ID.ne(excludingLineId))
        .fetch()
        .mapNotNull { record -> record.into(lines).targetKey() }
        .toSet()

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
                DSL.row(resultValues(line).map { (field, value) -> typed(field, value) })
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

    private fun <T> typed(field: Field<T>, value: Any?): Field<T> =
        DSL.value(field.dataType.convert(value), field.dataType).cast(field.dataType)

    private fun ImportLineCriteria.toCondition(): Condition = DSL.and(
        listOfNotNull(
            text?.let { text -> lines.NAME.containsIgnoringAccents(text).or(lines.DESCRIPTION.containsIgnoringAccents(text)) },
            pending?.let { requested -> if (requested) pendingCondition() else DSL.not(pendingCondition()) },
            actions?.takeIf { it.isNotEmpty() }?.let { actions -> lines.ACTION.`in`(actions.map(ImportAction::name)) }
        )
    )

    private fun pendingCondition(): Condition {

        val missingCenters = lines.ID_COST_CENTER.isNull.or(lines.ID_CLASSIFICATION.isNull)

        val missingTarget = lines.ID_TARGET_MOVEMENT.isNull
            .and(lines.ID_TARGET_PURCHASE.isNull)
            .and(lines.ID_TARGET_TRANSFER.isNull)
            .and(lines.ID_TARGET_RECURRING.isNull)

        return DSL.or(
            lines.ACTION.eq(ImportAction.CREATE.name).and(missingCenters),
            lines.ACTION.eq(ImportAction.CREATE_RECURRING.name).and(missingCenters),
            lines.ACTION.`in`(
                ImportAction.LINK.name,
                ImportAction.INVOICE_PAYMENT.name,
                ImportAction.LAUNCH_RECURRING.name
            ).and(missingTarget),
            lines.ACTION.eq(ImportAction.TRANSFER.name).and(lines.ID_TARGET_WALLET.isNull),
            lines.ACTION.eq(ImportAction.COMPARTMENT.name).and(lines.ID_TARGET_COMPARTMENT.isNull)
        )
    }

    private fun selectJoined() = dsl.select().from(lines).joinReferences()

    private fun <R : Record> SelectJoinStep<R>.joinReferences(): SelectJoinStep<R> = this
        .leftJoin(costCenters).on(costCenters.ID.eq(lines.ID_COST_CENTER))
        .leftJoin(classifications).on(classifications.ID.eq(lines.ID_CLASSIFICATION))
        .leftJoin(targetWallets).on(targetWallets.ID.eq(lines.ID_TARGET_WALLET))
        .leftJoin(targetCompartments).on(targetCompartments.ID.eq(lines.ID_TARGET_COMPARTMENT))
        .leftJoin(createdCompartmentMovements).on(createdCompartmentMovements.ID.eq(lines.ID_CREATED_COMPARTMENT_MOVEMENT))

    private fun hydrate(import: Import, records: List<Record>): List<ImportLine> {

        val lineRecords = records.map { it.into(lines) }

        val candidates = loadCandidates(lineRecords)

        return records.mapIndexed { index, record ->

            val lineRecord = lineRecords[index]
            val costCenterRecord = record.into(costCenters)
            val classificationRecord = record.into(classifications)
            val walletRecord = record.into(targetWallets)
            val compartmentRecord = record.into(targetCompartments)
            val createdMovementRecord = record.into(createdCompartmentMovements)

            ImportLine(
                import = import,
                position = lineRecord.position!!,
                postedOn = lineRecord.postedOn!!,
                value = lineRecord.value!!,
                fitId = lineRecord.fitId!!,
                description = lineRecord.description!!,
                name = lineRecord.name!!,
                installment = lineRecord.installment,
                installments = lineRecord.installments,
                kind = OfxTransactionKind.valueOf(lineRecord.kind!!),
                action = ImportAction.valueOf(lineRecord.action!!),
                alreadyImported = lineRecord.alreadyImported!!,
                alreadyRegistered = lineRecord.alreadyRegistered!!,
                fromMemory = lineRecord.fromMemory!!,
                differentValue = lineRecord.differentValue!!,
                costCenter = costCenterRecord.id?.let { costCenterRecord.toCostCenterReference() },
                classification = classificationRecord.id?.let { classificationRecord.toClassificationReference() },
                targetWallet = walletRecord.id?.let { walletRecord.toWalletReference() },
                targetCompartment = compartmentRecord.id?.let {
                    ImportCompartment(
                        id = compartmentRecord.id!!,
                        externalId = compartmentRecord.externalId!!,
                        name = compartmentRecord.name!!,
                        balance = compartmentRecord.balance!!,
                        walletId = compartmentRecord.idWallet!!
                    )
                },
                link = lineRecord.targetKey()?.let { candidates[it] },
                createdMovementId = lineRecord.idCreatedMovement,
                createdPurchaseId = lineRecord.idCreatedPurchase,
                createdTransferId = lineRecord.idCreatedTransfer,
                createdRecurringId = lineRecord.idCreatedRecurring,
                createdCompartmentMovementId = lineRecord.idCreatedCompartmentMovement,
                createdCompartmentMovementExternalId = createdMovementRecord.externalId,
                compartmentName = lineRecord.compartmentName,
                previousValue = lineRecord.previousValue,
                previousEstimated = lineRecord.previousEstimated!!,
                ignoreReason = lineRecord.ignoreReason,
                ignoreReasonOn = lineRecord.ignoreReasonOn,
                created = lineRecord.createdKeys().mapNotNull { candidates[it] }
            ).also { line ->
                line.restore(lineRecord.id, lineRecord.externalId, lineRecord.version, lineRecord.createdOn, lineRecord.lastUpdate)
            }
        }
    }

    private fun loadCandidates(records: List<ImportLinesRecord>): Map<Pair<ImportCandidateKind, Long>, ImportCandidate> {

        val movementIds = records.mapNotNull { it.idTargetMovement }
        val purchaseIds = records.mapNotNull { it.idTargetPurchase }
        val transferIds = records.mapNotNull { it.idTargetTransfer }
        val recurringIds = records.mapNotNull { it.idTargetRecurring }
        val createdMovementIds = records.mapNotNull { it.idCreatedMovement }
        val createdPurchaseIds = records.mapNotNull { it.idCreatedPurchase }
        val createdTransferIds = records.mapNotNull { it.idCreatedTransfer }
        val createdRecurringIds = records.mapNotNull { it.idCreatedRecurring }

        val loaded = buildList {
            if (movementIds.isNotEmpty() || createdMovementIds.isNotEmpty()) {
                add(importCandidateRepository.findMovements(movementIds + createdMovementIds))
            }
            if (purchaseIds.isNotEmpty() || createdPurchaseIds.isNotEmpty()) {
                add(importCandidateRepository.findPurchases(purchaseIds + createdPurchaseIds))
            }
            if (transferIds.isNotEmpty() || createdTransferIds.isNotEmpty()) {
                add(importCandidateRepository.findTransfers(transferIds + createdTransferIds))
            }
            if (recurringIds.isNotEmpty() || createdRecurringIds.isNotEmpty()) {
                add(importCandidateRepository.findRecurringMovements(recurringIds + createdRecurringIds))
            }
        }.flatten()

        return loaded.associateBy { candidate -> candidate.kind to candidate.id }
    }

    private fun ImportLinesRecord.createdKeys(): List<Pair<ImportCandidateKind, Long>> = listOfNotNull(
        idCreatedMovement?.let { ImportCandidateKind.MOVEMENT to it },
        idCreatedPurchase?.let { ImportCandidateKind.PURCHASE to it },
        idCreatedTransfer?.let { ImportCandidateKind.TRANSFER to it },
        idCreatedRecurring?.let { ImportCandidateKind.RECURRING to it }
    )

    private fun ImportLinesRecord.targetKey(): Pair<ImportCandidateKind, Long>? = when {
        idTargetMovement != null -> ImportCandidateKind.MOVEMENT to idTargetMovement!!
        idTargetPurchase != null -> ImportCandidateKind.PURCHASE to idTargetPurchase!!
        idTargetTransfer != null -> ImportCandidateKind.TRANSFER to idTargetTransfer!!
        idTargetRecurring != null -> ImportCandidateKind.RECURRING to idTargetRecurring!!
        else -> null
    }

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

data class ImportLineCriteria(
    val text: String? = null,
    val pending: Boolean? = null,
    val actions: List<ImportAction>? = null
)
