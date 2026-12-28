package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.ClosingSummary
import br.com.webbudget.server.domain.entities.financial.DueMovement
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.MovementImportReference
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.entities.financial.RecurringMovementReference
import br.com.webbudget.server.infrastructure.repository.ROWS_PER_STATEMENT
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.infrastructure.repository.typedValue
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_LAUNCHES
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import br.com.webbudget.server.jooq.registration.tables.references.CARDS
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Record
import org.jooq.SelectJoinStep
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Repository
class MovementRepository(
    private val dsl: DSLContext
) {

    private val movements = MOVEMENTS.`as`("movements")
    private val classifications = CLASSIFICATIONS.`as`("classifications")
    private val costCenters = COST_CENTERS.`as`("cost_centers")
    private val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")
    private val payments = PAYMENTS.`as`("payments")
    private val wallets = WALLETS.`as`("wallets")
    private val cards = CARDS.`as`("cards")
    private val invoices = INVOICES.`as`("invoices")
    private val invoiceCards = CARDS.`as`("invoice_cards")
    private val invoiceFinancialPeriods = FINANCIAL_PERIODS.`as`("invoice_financial_periods")
    private val recurringLaunches = RECURRING_LAUNCHES.`as`("recurring_launches")
    private val recurringMovements = RECURRING_MOVEMENTS.`as`("recurring_movements")
    private val recurringCards = CARDS.`as`("recurring_cards")
    private val reimbursementImports = IMPORTS.`as`("reimbursement_imports")

    fun existsByFinancialPeriod(financialPeriodId: Long): Boolean = dsl.fetchExists(
        dsl.selectOne().from(MOVEMENTS).where(MOVEMENTS.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
    )

    fun findByExternalId(externalId: UUID): Movement? = selectJoined()
        .where(movements.EXTERNAL_ID.eq(externalId))
        .fetchOne()
        ?.toMovement()

    fun findByExternalIds(externalIds: Collection<UUID>): List<Movement> = selectJoined()
        .where(movements.EXTERNAL_ID.`in`(externalIds))
        .fetch { record -> record.toMovement() }

    fun findById(id: Long): Movement? = selectJoined()
        .where(movements.ID.eq(id))
        .fetchOne()
        ?.toMovement()

    fun findByIds(ids: Collection<Long>): List<Movement> = selectJoined()
        .where(movements.ID.`in`(ids))
        .fetch { record -> record.toMovement() }

    fun findAll(filter: MovementCriteria, today: LocalDate, pageable: Pageable): PagedModel<Movement> {

        val condition = filter.toCondition(today)

        val sortable = mapOf(
            "name" to movements.NAME,
            "dueDate" to movements.DUE_DATE,
            "costCenter" to costCenters.NAME,
            "value" to movements.VALUE,
            "status" to movements.STATUS,
            "createdOn" to movements.CREATED_ON
        )

        val content = selectJoined()
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, movements.CREATED_ON, movements.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()
            .map { record -> record.toMovement() }

        val total = dsl.fetchCount(dsl.selectOne().from(movements).joinReferences().where(condition))

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByStatus(filter: MovementCriteria, today: LocalDate): Map<Movement.Status, Int> = dsl
        .select(movements.STATUS, DSL.count())
        .from(movements)
        .joinReferences()
        .where(filter.copy(statuses = null).toCondition(today))
        .groupBy(movements.STATUS)
        .fetch()
        .associate { record -> Movement.Status.valueOf(record.value1()!!) to record.value2()!! }

    private fun MovementCriteria.toCondition(today: LocalDate): Condition {

        val pastDue = movements.STATUS.eq(Movement.Status.OPEN.name).and(movements.DUE_DATE.lt(today))

        return DSL.and(
            listOfNotNull(
                text?.let { text -> movements.NAME.containsIgnoringAccents(text) },
                type?.let { type -> movements.TYPE.eq(type.name) },
                statuses?.takeIf { it.isNotEmpty() }
                    ?.let { statuses -> movements.STATUS.`in`(statuses.map(Movement.Status::name)) },
                overdue?.let { requested -> if (requested) pastDue else DSL.not(pastDue) },
                classification?.let { classifications.EXTERNAL_ID.eq(it) },
                costCenter?.let { costCenters.EXTERNAL_ID.eq(it) },
                financialPeriods?.takeIf { it.isNotEmpty() }?.let { this@MovementRepository.financialPeriods.EXTERNAL_ID.`in`(it) },
                dueFrom?.let { movements.DUE_DATE.ge(it) },
                dueTo?.let { movements.DUE_DATE.le(it) },
                invoicePayments?.let { requested -> if (requested) movements.ID_INVOICE.isNotNull else movements.ID_INVOICE.isNull }
            )
        )
    }

    fun existsOpenInFinancialPeriod(financialPeriodId: Long): Boolean = dsl.fetchExists(
        dsl.selectOne().from(MOVEMENTS)
            .where(MOVEMENTS.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
            .and(MOVEMENTS.STATUS.eq(Movement.Status.OPEN.name))
    )

    fun summarizeOpenByType(financialPeriodId: Long): Map<Movement.Type, ClosingSummary.OpenTotal> = dsl
        .select(movements.TYPE, DSL.count(), DSL.sum(movements.VALUE))
        .from(movements)
        .where(movements.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .and(movements.STATUS.eq(Movement.Status.OPEN.name))
        .groupBy(movements.TYPE)
        .fetch()
        .associate { record ->
            Movement.Type.valueOf(record.value1()!!) to ClosingSummary.OpenTotal(record.value2()!!, record.value3() ?: BigDecimal.ZERO)
        }

    fun findOpenDueBetween(from: LocalDate, to: LocalDate): List<DueMovement> = dsl
        .select(movements.NAME, movements.TYPE, movements.VALUE, movements.DUE_DATE)
        .from(movements)
        .where(movements.STATUS.eq(Movement.Status.OPEN.name))
        .and(movements.DUE_DATE.between(from, to))
        .orderBy(movements.DUE_DATE, movements.NAME, movements.ID)
        .fetch { record ->
            DueMovement(
                name = record.value1()!!,
                type = Movement.Type.valueOf(record.value2()!!),
                value = record.value3()!!,
                dueDate = record.value4()!!
            )
        }

    fun sumPaidValueByPeriodAndType(financialPeriodIds: Collection<Long>): Map<Long, Map<Movement.Type, BigDecimal>> = dsl
        .select(movements.ID_FINANCIAL_PERIOD, movements.TYPE, DSL.sum(payments.VALUE_PAID))
        .from(movements)
        .join(payments).on(payments.ID_MOVEMENT.eq(movements.ID))
        .where(movements.ID_FINANCIAL_PERIOD.`in`(financialPeriodIds))
        .and(payments.METHOD.eq(Payment.Method.WALLET.name))
        .groupBy(movements.ID_FINANCIAL_PERIOD, movements.TYPE)
        .fetch()
        .groupBy({ record -> record.value1()!! }) { record ->
            Movement.Type.valueOf(record.value2()!!) to (record.value3() ?: BigDecimal.ZERO)
        }
        .mapValues { entry -> entry.value.toMap() }

    fun sumPaidOnCard(financialPeriodId: Long): BigDecimal = dsl
        .select(DSL.coalesce(DSL.sum(payments.VALUE_PAID), BigDecimal.ZERO))
        .from(movements)
        .join(payments).on(payments.ID_MOVEMENT.eq(movements.ID))
        .where(movements.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .and(movements.TYPE.eq(Movement.Type.EXPENSE.name))
        .and(payments.METHOD.eq(Payment.Method.CARD.name))
        .fetchSingle()
        .value1()!!

    fun sumOpenExpenses(financialPeriodId: Long, today: LocalDate): OpenExpenses {

        val record = dsl
            .select(
                DSL.coalesce(DSL.sum(movements.VALUE), BigDecimal.ZERO),
                DSL.count().filterWhere(movements.DUE_DATE.lt(today))
            )
            .from(movements)
            .where(movements.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
            .and(movements.TYPE.eq(Movement.Type.EXPENSE.name))
            .and(movements.STATUS.eq(Movement.Status.OPEN.name))
            .fetchSingle()

        return OpenExpenses(record.value1()!!, record.value2()!!)
    }

    fun insert(movement: Movement): Movement {
        val record = dsl.insertInto(MOVEMENTS)
            .set(MOVEMENTS.EXTERNAL_ID, UUID.randomUUID())
            .set(MOVEMENTS.VERSION, 0)
            .set(MOVEMENTS.CREATED_ON, LocalDateTime.now())
            .set(MOVEMENTS.NAME, movement.name)
            .set(MOVEMENTS.TYPE, movement.type.name)
            .set(MOVEMENTS.VALUE, movement.value)
            .set(MOVEMENTS.DUE_DATE, movement.dueDate)
            .set(MOVEMENTS.STATUS, movement.status.name)
            .set(MOVEMENTS.DESCRIPTION, movement.description)
            .set(MOVEMENTS.ID_FINANCIAL_PERIOD, movement.financialPeriod.id)
            .set(MOVEMENTS.ID_CLASSIFICATION, movement.classification?.id)
            .set(MOVEMENTS.ID_COST_CENTER, movement.costCenter?.id)
            .set(MOVEMENTS.ID_INVOICE, movement.invoice?.id)
            .set(MOVEMENTS.ESTIMATED, movement.estimated)
            .returning()
            .fetchSingle()

        movement.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return movement
    }

    fun update(movement: Movement): Movement {
        val record = dsl.update(MOVEMENTS)
            .set(MOVEMENTS.ID_FINANCIAL_PERIOD, movement.financialPeriod.id)
            .set(MOVEMENTS.NAME, movement.name)
            .set(MOVEMENTS.VALUE, movement.value)
            .set(MOVEMENTS.DUE_DATE, movement.dueDate)
            .set(MOVEMENTS.STATUS, movement.status.name)
            .set(MOVEMENTS.DESCRIPTION, movement.description)
            .set(MOVEMENTS.ID_CLASSIFICATION, movement.classification?.id)
            .set(MOVEMENTS.ID_COST_CENTER, movement.costCenter?.id)
            .set(MOVEMENTS.ESTIMATED, movement.estimated)
            .set(MOVEMENTS.VERSION, MOVEMENTS.VERSION.plus(1))
            .set(MOVEMENTS.LAST_UPDATE, LocalDateTime.now())
            .where(MOVEMENTS.ID.eq(movement.id))
            .and(MOVEMENTS.VERSION.eq(movement.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        movement.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return movement
    }

    fun updateSettled(settled: List<Movement>) {

        val now = LocalDateTime.now()

        settled.chunked(ROWS_PER_STATEMENT).forEach { chunk ->

            val rows = chunk.map { movement ->
                DSL.row(
                    typedValue(MOVEMENTS.ID, movement.id),
                    typedValue(MOVEMENTS.VERSION, movement.version),
                    typedValue(MOVEMENTS.STATUS, movement.status.name),
                    typedValue(MOVEMENTS.VALUE, movement.value),
                    typedValue(MOVEMENTS.ESTIMATED, movement.estimated)
                )
            }
            val changes = DSL.values(*rows.toTypedArray()).`as`("changes", "id", "version", "status", "value", "estimated")

            val records = dsl.update(MOVEMENTS)
                .set(MOVEMENTS.STATUS, changes.field("status", MOVEMENTS.STATUS.dataType))
                .set(MOVEMENTS.VALUE, changes.field("value", MOVEMENTS.VALUE.dataType))
                .set(MOVEMENTS.ESTIMATED, changes.field("estimated", MOVEMENTS.ESTIMATED.dataType))
                .set(MOVEMENTS.VERSION, MOVEMENTS.VERSION.plus(1))
                .set(MOVEMENTS.LAST_UPDATE, now)
                .from(changes)
                .where(MOVEMENTS.ID.eq(changes.field("id", MOVEMENTS.ID.dataType)))
                .and(MOVEMENTS.VERSION.eq(changes.field("version", MOVEMENTS.VERSION.dataType)))
                .returning()
                .fetch()

            if (records.size != chunk.size) {
                throw concurrentUpdate()
            }

            val byId = chunk.associateBy { it.id }

            records.forEach { record ->
                byId.getValue(record.id).restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
            }
        }
    }

    fun deleteAll(movements: List<Movement>) {
        dsl.deleteFrom(MOVEMENTS)
            .where(MOVEMENTS.ID.`in`(movements.map { it.id }))
            .execute()
    }

    private fun selectJoined() = dsl.select().from(movements).joinReferences()

    private fun <R : Record> SelectJoinStep<R>.joinReferences(): SelectJoinStep<R> = this
        .leftJoin(classifications).on(classifications.ID.eq(movements.ID_CLASSIFICATION))
        .leftJoin(costCenters).on(costCenters.ID.eq(movements.ID_COST_CENTER))
        .join(financialPeriods).on(financialPeriods.ID.eq(movements.ID_FINANCIAL_PERIOD))
        .leftJoin(payments).on(payments.ID_MOVEMENT.eq(movements.ID))
        .leftJoin(wallets).on(wallets.ID.eq(payments.ID_WALLET))
        .leftJoin(cards).on(cards.ID.eq(payments.ID_CARD))
        .leftJoin(invoices).on(invoices.ID.eq(movements.ID_INVOICE))
        .leftJoin(invoiceCards).on(invoiceCards.ID.eq(invoices.ID_CARD))
        .leftJoin(invoiceFinancialPeriods).on(invoiceFinancialPeriods.ID.eq(invoices.ID_FINANCIAL_PERIOD))
        .leftJoin(recurringLaunches).on(recurringLaunches.ID_MOVEMENT.eq(movements.ID))
        .leftJoin(recurringMovements).on(recurringMovements.ID.eq(recurringLaunches.ID_RECURRING_MOVEMENT))
        .leftJoin(recurringCards).on(recurringCards.ID.eq(recurringMovements.ID_CARD))
        .leftJoin(reimbursementImports).on(reimbursementImports.ID_REIMBURSEMENT_MOVEMENT.eq(movements.ID))

    private fun Record.toMovement(): Movement {

        val paymentRecord = into(payments)
        val payment = paymentRecord.id?.let {
            val walletRecord = into(wallets)
            val cardRecord = into(cards)
            paymentRecord.toPayment(
                wallet = walletRecord.id?.let { walletRecord.toWalletReference() },
                card = cardRecord.id?.let { cardRecord.toCardReference() }
            )
        }

        val classificationRecord = into(classifications)
        val costCenterRecord = into(costCenters)
        val financialPeriod = into(financialPeriods).toFinancialPeriodReference()
        val invoiceRecord = into(invoices)
        val recurringRecord = into(recurringMovements)
        val recurringCardRecord = into(recurringCards)
        val reimbursementImportRecord = into(reimbursementImports)

        val recurringReference = recurringRecord.id?.let {
            RecurringMovementReference(
                externalId = recurringRecord.externalId!!,
                name = recurringRecord.name!!,
                card = recurringCardRecord.id?.let { recurringCardRecord.toCardReference() }
            )
        }

        val invoice = invoiceRecord.id?.let {
            Invoice(into(invoiceCards).toCardReference(), into(invoiceFinancialPeriods).toFinancialPeriodReference(), Invoice.Status.valueOf(invoiceRecord.status!!))
                .also { it.restore(invoiceRecord.id, invoiceRecord.externalId, invoiceRecord.version, invoiceRecord.createdOn, invoiceRecord.lastUpdate) }
        }

        return into(movements).toMovement(
            classification = classificationRecord.id?.let { classificationRecord.toClassificationReference() },
            costCenter = costCenterRecord.id?.let { costCenterRecord.toCostCenterReference() },
            financialPeriod = financialPeriod,
            payment = payment,
            invoice = invoice,
            recurringMovement = recurringReference,
            importReimbursement = reimbursementImportRecord.id?.let {
                MovementImportReference(reimbursementImportRecord.externalId!!, reimbursementImportRecord.fileName!!)
            }
        )
    }
}

data class OpenExpenses(
    val total: BigDecimal,
    val overdueCount: Int
)

data class MovementCriteria(
    val text: String? = null,
    val type: Movement.Type? = null,
    val statuses: List<Movement.Status>? = null,
    val overdue: Boolean? = null,
    val classification: UUID? = null,
    val costCenter: UUID? = null,
    val financialPeriods: List<UUID>? = null,
    val dueFrom: LocalDate? = null,
    val dueTo: LocalDate? = null,
    val invoicePayments: Boolean? = null
)

