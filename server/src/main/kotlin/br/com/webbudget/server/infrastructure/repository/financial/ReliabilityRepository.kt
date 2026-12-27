package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Overview
import br.com.webbudget.server.domain.entities.financial.WalletEntry
import br.com.webbudget.server.infrastructure.repository.inYear
import br.com.webbudget.server.jooq.financial.tables.references.REPORT_LINES
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.registration.tables.references.CLASSIFICATIONS
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import br.com.webbudget.server.jooq.registration.tables.references.WALLET_TOTALS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.DatePart
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.math.RoundingMode

@Repository
class ReliabilityRepository(
    private val dsl: DSLContext
) {

    class WalletBalances(val total: BigDecimal, val count: Int)

    class Adjustments(val initialBalances: Overview.InitialBalances, val total: BigDecimal, val ofTheYear: Overview.Adjustments)

    class Expenses(val total: BigDecimal, val generic: BigDecimal)

    private val lines = REPORT_LINES.`as`("report_lines")
    private val periods = FINANCIAL_PERIODS.`as`("financial_periods")
    private val classifications = CLASSIFICATIONS.`as`("classifications")
    private val entries = WALLET_ENTRIES.`as`("wallet_entries")
    private val earlierEntries = WALLET_ENTRIES.`as`("earlier_wallet_entries")
    private val walletTotals = WALLET_TOTALS.`as`("wallet_totals")

    private val hasEarlierEntry = DSL.exists(
        DSL.selectOne()
            .from(earlierEntries)
            .where(
                earlierEntries.ID_WALLET.eq(entries.ID_WALLET).and(
                    earlierEntries.CREATED_ON.lt(entries.CREATED_ON).or(
                        earlierEntries.CREATED_ON.eq(entries.CREATED_ON).and(earlierEntries.ID.lt(entries.ID))
                    )
                )
            )
    )

    fun sumWalletTotals(): WalletBalances {

        val record = dsl.select(DSL.coalesce(DSL.sum(walletTotals.TOTAL_BALANCE), BigDecimal.ZERO), DSL.count())
            .from(walletTotals)
            .fetchSingle()

        return WalletBalances(record.value1(), record.value2())
    }

    fun summarizeAdjustments(year: Int?): Adjustments {

        val adjustments = DSL.select(entries.DIRECTION, entries.VALUE, entries.CREATED_ON, DSL.field(hasEarlierEntry).`as`(HAS_EARLIER))
            .from(entries)
            .where(entries.ORIGIN.eq(WalletEntry.Origin.ADJUSTMENT.name))
            .asTable("adjustments")

        val value = adjustments.field(entries.VALUE)!!
        val direction = adjustments.field(entries.DIRECTION)!!
        val createdOn = adjustments.field(entries.CREATED_ON)!!
        val hasEarlier = adjustments.field(HAS_EARLIER, Boolean::class.java)!!

        val isCredit = direction.eq(WalletEntry.Direction.CREDIT.name)
        val isDebit = direction.eq(WalletEntry.Direction.DEBIT.name)
        val isInitialBalance = hasEarlier.isFalse
        val isAdjustment = hasEarlier.isTrue
        val isOfTheYear = isAdjustment.and(year?.let { DSL.extract(createdOn, DatePart.YEAR).eq(it) } ?: DSL.noCondition())

        fun totalOf(condition: Condition) = DSL.coalesce(DSL.sum(value).filterWhere(condition), BigDecimal.ZERO)

        val record = dsl
            .select(
                DSL.count().filterWhere(isInitialBalance),
                totalOf(isInitialBalance.and(isCredit)),
                totalOf(isInitialBalance.and(isDebit)),
                totalOf(isAdjustment.and(isCredit)),
                totalOf(isAdjustment.and(isDebit)),
                DSL.count().filterWhere(isOfTheYear),
                totalOf(isOfTheYear.and(isCredit)),
                totalOf(isOfTheYear.and(isDebit))
            )
            .from(adjustments)
            .fetchSingle()

        return Adjustments(
            initialBalances = Overview.InitialBalances(record.value2().subtract(record.value3()), record.value1()),
            total = record.value4().subtract(record.value5()),
            ofTheYear = Overview.Adjustments(record.value6(), record.value7(), record.value8())
        )
    }

    fun medianExpenseOfClosedPeriods(): Overview.CostOfLiving {

        val window = DSL.select(periods.ID)
            .from(periods)
            .where(periods.STATUS.eq(CLOSED))
            .orderBy(periods.ENDING_AT.desc(), periods.ID.desc())
            .limit(COST_OF_LIVING_WINDOW)

        val expenses = dsl.select(DSL.coalesce(DSL.sum(lines.VALUE), BigDecimal.ZERO))
            .from(periods)
            .leftJoin(lines).on(lines.ID_FINANCIAL_PERIOD.eq(periods.ID).and(lines.TYPE.eq(Movement.Type.EXPENSE.name)))
            .where(periods.ID.`in`(window))
            .groupBy(periods.ID)
            .fetch { record -> record.value1() }

        return Overview.CostOfLiving(expenses.median()?.setScale(MONEY_SCALE, RoundingMode.HALF_UP), expenses.size)
    }

    fun sumExpenses(year: Int?): Expenses {

        val total = DSL.coalesce(DSL.sum(lines.VALUE), BigDecimal.ZERO)
        val generic = DSL.coalesce(DSL.sum(lines.VALUE).filterWhere(classifications.GENERIC.isTrue), BigDecimal.ZERO)

        val record = dsl.select(total, generic)
            .from(lines)
            .join(periods).on(periods.ID.eq(lines.ID_FINANCIAL_PERIOD))
            .leftJoin(classifications).on(classifications.ID.eq(lines.ID_CLASSIFICATION))
            .where(lines.TYPE.eq(Movement.Type.EXPENSE.name).and(periods.ENDING_AT.inYear(year)))
            .fetchSingle()

        return Expenses(record.value1(), record.value2())
    }

    fun findGenericClassifications(): List<Overview.GenericClassification> = dsl
        .select(classifications.EXTERNAL_ID, classifications.NAME)
        .from(classifications)
        .where(classifications.GENERIC.isTrue.and(classifications.TYPE.eq(Movement.Type.EXPENSE.name)))
        .orderBy(classifications.NAME, classifications.ID)
        .fetch { record -> Overview.GenericClassification(record.value1()!!, record.value2()!!) }

    companion object {
        private const val CLOSED = "CLOSED"
        private const val COST_OF_LIVING_WINDOW = 12
        private const val MONEY_SCALE = 2
        private const val HAS_EARLIER = "has_earlier"
    }
}
