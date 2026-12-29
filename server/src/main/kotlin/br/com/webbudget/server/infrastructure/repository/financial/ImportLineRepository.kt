package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.ImportTotals
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
class ImportLineRepository(
    private val dsl: DSLContext,
    private val assembler: ImportLineAssembler
) {

    private val lines = assembler.lines

    fun findByExternalId(import: Import, externalId: UUID): ImportLine? = assembler.hydrate(
        import,
        assembler.selectJoined()
            .where(lines.ID_IMPORT.eq(import.id))
            .and(lines.EXTERNAL_ID.eq(externalId))
            .fetch()
    ).firstOrNull()

    fun findByExternalIds(import: Import, externalIds: Collection<UUID>): List<ImportLine> = assembler.hydrate(
        import,
        assembler.selectJoined()
            .where(lines.ID_IMPORT.eq(import.id))
            .and(lines.EXTERNAL_ID.`in`(externalIds))
            .fetch()
    )

    fun findAll(import: Import): List<ImportLine> = assembler.hydrate(
        import,
        assembler.selectJoined()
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

        val records = assembler.selectJoined()
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, lines.CREATED_ON, lines.ID, listOf(lines.POSTED_ON.asc(), lines.POSITION.asc())))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()

        val total = dsl.fetchCount(assembler.joinReferences(dsl.selectOne().from(lines)).where(condition))

        return pagedModelOf(assembler.hydrate(import, records), pageable, total.toLong())
    }

    fun totals(importId: Long): ImportTotals {

        val pending = pendingCondition()

        val linkedTransfer = lines.ACTION.eq(ImportAction.LINK.name).and(lines.ID_TARGET_TRANSFER.isNotNull)

        val rows = dsl
            .select(lines.ACTION, DSL.count(), DSL.count().filterWhere(pending), DSL.count().filterWhere(linkedTransfer))
            .from(lines)
            .where(lines.ID_IMPORT.eq(importId))
            .groupBy(lines.ACTION)
            .fetch()

        val byAction = rows.associate { row -> ImportAction.valueOf(row.value1()!!) to row.value2()!! }

        return ImportTotals(
            lines = byAction.values.sum(),
            pending = rows.sumOf { row -> row.value3()!! },
            ignored = byAction[ImportAction.IGNORE] ?: 0,
            byAction = byAction,
            linkedTransfers = rows.sumOf { row -> row.value4()!! }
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
}

data class ImportLineCriteria(
    val text: String? = null,
    val pending: Boolean? = null,
    val actions: List<ImportAction>? = null
)
