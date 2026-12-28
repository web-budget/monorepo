package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCompartment
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.infrastructure.repository.ROWS_PER_STATEMENT
import br.com.webbudget.server.infrastructure.repository.insertRows
import br.com.webbudget.server.jooq.financial.tables.references.IMPORT_NAME_MEMORIES
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.COMPARTMENTS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class ImportNameMemoryRepository(
    private val dsl: DSLContext
) {

    private val memories = IMPORT_NAME_MEMORIES.`as`("import_name_memories")
    private val costCenters = COST_CENTERS.`as`("cost_centers")
    private val classifications = CLASSIFICATIONS.`as`("classifications")
    private val wallets = WALLETS.`as`("wallets")
    private val compartments = COMPARTMENTS.`as`("compartments")

    fun saveAll(importMemories: List<ImportNameMemory>) {

        val now = LocalDateTime.now()
        val remembered = listOf<Field<*>>(
            IMPORT_NAME_MEMORIES.ACTION,
            IMPORT_NAME_MEMORIES.ID_COST_CENTER,
            IMPORT_NAME_MEMORIES.ID_CLASSIFICATION,
            IMPORT_NAME_MEMORIES.ID_WALLET,
            IMPORT_NAME_MEMORIES.ID_RECURRING_MOVEMENT,
            IMPORT_NAME_MEMORIES.ID_COMPARTMENT,
            IMPORT_NAME_MEMORIES.DISPLAY_NAME
        )

        importMemories
            .associateBy { memory -> memory.target to memory.normalizedName }
            .values
            .chunked(ROWS_PER_STATEMENT)
            .forEach { chunk ->
                dsl.insertRows(IMPORT_NAME_MEMORIES, chunk.map { insertionValues(it, now) })
                    .onConflict(IMPORT_NAME_MEMORIES.TARGET, IMPORT_NAME_MEMORIES.NORMALIZED_NAME)
                    .doUpdate()
                    .set(remembered.associateWith { DSL.excluded(it) })
                    .set(IMPORT_NAME_MEMORIES.VERSION, IMPORT_NAME_MEMORIES.VERSION.plus(1))
                    .set(IMPORT_NAME_MEMORIES.LAST_UPDATE, now)
                    .execute()
            }
    }

    private fun insertionValues(memory: ImportNameMemory, now: LocalDateTime): Map<Field<*>, Any?> = linkedMapOf(
        IMPORT_NAME_MEMORIES.EXTERNAL_ID to UUID.randomUUID(),
        IMPORT_NAME_MEMORIES.VERSION to 0.toShort(),
        IMPORT_NAME_MEMORIES.CREATED_ON to now,
        IMPORT_NAME_MEMORIES.TARGET to memory.target.name,
        IMPORT_NAME_MEMORIES.NORMALIZED_NAME to memory.normalizedName,
        IMPORT_NAME_MEMORIES.ACTION to memory.action.name,
        IMPORT_NAME_MEMORIES.ID_COST_CENTER to memory.costCenter?.id,
        IMPORT_NAME_MEMORIES.ID_CLASSIFICATION to memory.classification?.id,
        IMPORT_NAME_MEMORIES.ID_WALLET to memory.wallet?.id,
        IMPORT_NAME_MEMORIES.ID_RECURRING_MOVEMENT to memory.recurringId,
        IMPORT_NAME_MEMORIES.ID_COMPARTMENT to memory.compartment?.id,
        IMPORT_NAME_MEMORIES.DISPLAY_NAME to memory.displayName
    )

    fun findByNames(target: Import.Target, normalizedNames: Collection<String>): Map<String, ImportNameMemory> = dsl
        .select()
        .from(memories)
        .leftJoin(costCenters).on(costCenters.ID.eq(memories.ID_COST_CENTER))
        .leftJoin(classifications).on(classifications.ID.eq(memories.ID_CLASSIFICATION))
        .leftJoin(wallets).on(wallets.ID.eq(memories.ID_WALLET))
        .leftJoin(compartments).on(compartments.ID.eq(memories.ID_COMPARTMENT))
        .where(memories.TARGET.eq(target.name))
        .and(memories.NORMALIZED_NAME.`in`(normalizedNames))
        .fetch()
        .map { record ->

            val memoryRecord = record.into(memories)
            val costCenterRecord = record.into(costCenters)
            val classificationRecord = record.into(classifications)
            val walletRecord = record.into(wallets)
            val compartmentRecord = record.into(compartments)

            ImportNameMemory(
                target = target,
                normalizedName = memoryRecord.normalizedName!!,
                action = ImportAction.valueOf(memoryRecord.action!!),
                costCenter = costCenterRecord.id?.let { costCenterRecord.toCostCenterReference() },
                classification = classificationRecord.id?.let { classificationRecord.toClassificationReference() },
                wallet = walletRecord.id?.let { walletRecord.toWalletReference() },
                recurringId = memoryRecord.idRecurringMovement,
                displayName = memoryRecord.displayName,
                compartment = compartmentRecord.id?.let {
                    ImportCompartment(
                        id = compartmentRecord.id!!,
                        externalId = compartmentRecord.externalId!!,
                        name = compartmentRecord.name!!,
                        balance = compartmentRecord.balance!!,
                        walletId = compartmentRecord.idWallet!!
                    )
                }
            ).also { memory ->
                memory.restore(memoryRecord.id, memoryRecord.externalId, memoryRecord.version, memoryRecord.createdOn, memoryRecord.lastUpdate)
            }
        }
        .associateBy { memory -> memory.normalizedName }
}
