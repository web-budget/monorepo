package br.com.webbudget.server.infrastructure.repository.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.entities.registration.FinancialPeriod.Status
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.excluding
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.financial.tables.references.PERIOD_RESULTS
import br.com.webbudget.server.jooq.registration.tables.FinancialPeriods
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Record
import org.jooq.SelectWhereStep
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Repository
class FinancialPeriodRepository(
    private val dsl: DSLContext
) {

    fun findByExternalId(externalId: UUID): FinancialPeriod? {
        val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")
        return dsl.selectFrom(financialPeriods)
            .where(financialPeriods.EXTERNAL_ID.eq(externalId))
            .fetchOne { record -> record.toFinancialPeriod() }
    }

    fun findAll(filter: String?, statuses: Collection<Status>, pageable: Pageable): PagedModel<FinancialPeriodListing> {

        val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")
        val periodResults = PERIOD_RESULTS.`as`("period_results")

        val select = dsl.select(*financialPeriods.fields(), periodResults.RESULT)
            .from(financialPeriods)
            .leftJoin(periodResults).on(periodResults.ID_FINANCIAL_PERIOD.eq(financialPeriods.ID))

        return page(pageable, financialPeriods, filterCondition(financialPeriods, filter, statuses), select) { record ->
            FinancialPeriodListing(record.into(financialPeriods).toFinancialPeriod(), record.get(periodResults.RESULT))
        }
    }

    fun countByStatus(filter: String?): Map<Status, Int> {

        val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")

        return dsl.select(financialPeriods.STATUS, DSL.count())
            .from(financialPeriods)
            .where(filterCondition(financialPeriods, filter, Status.entries))
            .groupBy(financialPeriods.STATUS)
            .fetch()
            .associate { record -> Status.valueOf(record.value1()!!) to record.value2()!! }
    }

    fun findByStatus(status: Status, pageable: Pageable): PagedModel<FinancialPeriod> {

        val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")
        val condition = financialPeriods.STATUS.eq(status.name)

        return page(pageable, financialPeriods, condition, dsl.selectFrom(financialPeriods)) { record ->
            record.toFinancialPeriod()
        }
    }

    fun existsByName(name: String, excludingExternalId: UUID? = null): Boolean = dsl.fetchExists(
        dsl.selectOne().from(FINANCIAL_PERIODS)
            .where(FINANCIAL_PERIODS.NAME.equalIgnoreCase(name))
            .and(FINANCIAL_PERIODS.EXTERNAL_ID.excluding(excludingExternalId))
    )

    fun existsOverlapping(startingAt: LocalDate, endingAt: LocalDate, excludingExternalId: UUID? = null): Boolean =
        dsl.fetchExists(
            dsl.selectOne().from(FINANCIAL_PERIODS)
                .where(FINANCIAL_PERIODS.STARTING_AT.le(endingAt))
                .and(FINANCIAL_PERIODS.ENDING_AT.ge(startingAt))
                .and(FINANCIAL_PERIODS.EXTERNAL_ID.excluding(excludingExternalId))
        )

    fun existsByExternalIdAndStatusIn(externalId: UUID, statuses: Collection<Status>): Boolean = dsl.fetchExists(
        dsl.selectOne().from(FINANCIAL_PERIODS)
            .where(FINANCIAL_PERIODS.EXTERNAL_ID.eq(externalId))
            .and(FINANCIAL_PERIODS.STATUS.`in`(statuses.map { it.name }))
    )

    fun findLastClosedExternalId(): UUID? = dsl.select(FINANCIAL_PERIODS.EXTERNAL_ID)
        .from(FINANCIAL_PERIODS)
        .where(FINANCIAL_PERIODS.STATUS.eq(Status.CLOSED.name))
        .orderBy(FINANCIAL_PERIODS.ENDING_AT.desc(), FINANCIAL_PERIODS.ID.desc())
        .limit(1)
        .fetchOne()
        ?.value1()

    fun findLastStartingAt(): LocalDate? = dsl.select(DSL.max(FINANCIAL_PERIODS.STARTING_AT))
        .from(FINANCIAL_PERIODS)
        .fetchSingle()
        .value1()

    fun existsClosedEndingAfter(endingAt: LocalDate): Boolean = dsl.fetchExists(
        dsl.selectOne().from(FINANCIAL_PERIODS)
            .where(FINANCIAL_PERIODS.STATUS.eq(Status.CLOSED.name))
            .and(FINANCIAL_PERIODS.ENDING_AT.gt(endingAt))
    )

    fun updateStatus(financialPeriodId: Long, from: Status, to: Status) {
        val updated = dsl.update(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.STATUS, to.name)
            .set(FINANCIAL_PERIODS.VERSION, FINANCIAL_PERIODS.VERSION.plus(1))
            .set(FINANCIAL_PERIODS.LAST_UPDATE, LocalDateTime.now())
            .where(FINANCIAL_PERIODS.ID.eq(financialPeriodId))
            .and(FINANCIAL_PERIODS.STATUS.eq(from.name))
            .execute()

        if (updated == 0) {
            throw concurrentUpdate()
        }
    }

    fun insert(financialPeriod: FinancialPeriod): FinancialPeriod {
        val record = dsl.insertInto(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.EXTERNAL_ID, UUID.randomUUID())
            .set(FINANCIAL_PERIODS.VERSION, 0)
            .set(FINANCIAL_PERIODS.CREATED_ON, LocalDateTime.now())
            .set(FINANCIAL_PERIODS.NAME, financialPeriod.name)
            .set(FINANCIAL_PERIODS.STARTING_AT, financialPeriod.startingAt)
            .set(FINANCIAL_PERIODS.ENDING_AT, financialPeriod.endingAt)
            .set(FINANCIAL_PERIODS.STATUS, financialPeriod.status.name)
            .set(FINANCIAL_PERIODS.EXPENSES_GOAL, financialPeriod.expensesGoal)
            .set(FINANCIAL_PERIODS.REVENUES_GOAL, financialPeriod.revenuesGoal)
            .returning()
            .fetchSingle()

        financialPeriod.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return financialPeriod
    }

    fun update(financialPeriod: FinancialPeriod): FinancialPeriod {
        val record = dsl.update(FINANCIAL_PERIODS)
            .set(FINANCIAL_PERIODS.NAME, financialPeriod.name)
            .set(FINANCIAL_PERIODS.STARTING_AT, financialPeriod.startingAt)
            .set(FINANCIAL_PERIODS.ENDING_AT, financialPeriod.endingAt)
            .set(FINANCIAL_PERIODS.STATUS, financialPeriod.status.name)
            .set(FINANCIAL_PERIODS.EXPENSES_GOAL, financialPeriod.expensesGoal)
            .set(FINANCIAL_PERIODS.REVENUES_GOAL, financialPeriod.revenuesGoal)
            .set(FINANCIAL_PERIODS.VERSION, FINANCIAL_PERIODS.VERSION.plus(1))
            .set(FINANCIAL_PERIODS.LAST_UPDATE, LocalDateTime.now())
            .where(FINANCIAL_PERIODS.ID.eq(financialPeriod.id))
            .and(FINANCIAL_PERIODS.VERSION.eq(financialPeriod.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        financialPeriod.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return financialPeriod
    }

    fun delete(financialPeriod: FinancialPeriod) {
        dsl.deleteFrom(FINANCIAL_PERIODS)
            .where(FINANCIAL_PERIODS.ID.eq(financialPeriod.id))
            .execute()
    }

    private fun filterCondition(financialPeriods: FinancialPeriods, filter: String?, statuses: Collection<Status>): Condition =
        DSL.and(
            listOfNotNull(
                filter?.let { text -> financialPeriods.NAME.containsIgnoringAccents(text) },
                financialPeriods.STATUS.`in`(statuses.map { it.name })
            )
        )

    private fun <R : Record, T : Any> page(
        pageable: Pageable,
        financialPeriods: FinancialPeriods,
        condition: Condition,
        select: SelectWhereStep<R>,
        mapper: (R) -> T
    ): PagedModel<T> {

        val sortable = mapOf(
            "name" to financialPeriods.NAME,
            "startingAt" to financialPeriods.STARTING_AT,
            "endingAt" to financialPeriods.ENDING_AT,
            "status" to financialPeriods.STATUS,
            "expensesGoal" to financialPeriods.EXPENSES_GOAL,
            "revenuesGoal" to financialPeriods.REVENUES_GOAL,
            "createdOn" to financialPeriods.CREATED_ON
        )

        val content = select
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, financialPeriods.CREATED_ON, financialPeriods.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()
            .map { record -> mapper(record) }

        val total = dsl.fetchCount(financialPeriods, condition)

        return pagedModelOf(content, pageable, total.toLong())
    }
}

data class FinancialPeriodListing(val financialPeriod: FinancialPeriod, val result: BigDecimal?)
