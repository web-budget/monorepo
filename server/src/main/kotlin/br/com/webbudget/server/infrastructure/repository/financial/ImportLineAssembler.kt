package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportCompartment
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.jooq.financial.tables.records.ImportLinesRecord
import br.com.webbudget.server.jooq.financial.tables.references.COMPARTMENT_MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_LINES
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.COMPARTMENTS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.jooq.DSLContext
import org.jooq.Record
import org.jooq.SelectJoinStep
import org.springframework.stereotype.Component

@Component
class ImportLineAssembler(
    private val dsl: DSLContext,
    private val importCandidateRepository: ImportCandidateRepository
) {

    val lines = IMPORT_LINES.`as`("import_lines")
    private val costCenters = COST_CENTERS.`as`("cost_centers")
    private val classifications = CLASSIFICATIONS.`as`("classifications")
    private val targetWallets = WALLETS.`as`("target_wallets")
    private val targetCompartments = COMPARTMENTS.`as`("target_compartments")
    private val createdCompartmentMovements = COMPARTMENT_MOVEMENTS.`as`("created_compartment_movements")

    fun selectJoined() = joinReferences(dsl.select().from(lines))

    fun <R : Record> joinReferences(query: SelectJoinStep<R>): SelectJoinStep<R> = query
        .leftJoin(costCenters).on(costCenters.ID.eq(lines.ID_COST_CENTER))
        .leftJoin(classifications).on(classifications.ID.eq(lines.ID_CLASSIFICATION))
        .leftJoin(targetWallets).on(targetWallets.ID.eq(lines.ID_TARGET_WALLET))
        .leftJoin(targetCompartments).on(targetCompartments.ID.eq(lines.ID_TARGET_COMPARTMENT))
        .leftJoin(createdCompartmentMovements).on(createdCompartmentMovements.ID.eq(lines.ID_CREATED_COMPARTMENT_MOVEMENT))

    fun hydrate(import: Import, records: List<Record>): List<ImportLine> {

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
}

internal fun ImportLinesRecord.targetKey(): Pair<ImportCandidateKind, Long>? = when {
    idTargetMovement != null -> ImportCandidateKind.MOVEMENT to idTargetMovement!!
    idTargetPurchase != null -> ImportCandidateKind.PURCHASE to idTargetPurchase!!
    idTargetTransfer != null -> ImportCandidateKind.TRANSFER to idTargetTransfer!!
    idTargetRecurring != null -> ImportCandidateKind.RECURRING to idTargetRecurring!!
    else -> null
}
