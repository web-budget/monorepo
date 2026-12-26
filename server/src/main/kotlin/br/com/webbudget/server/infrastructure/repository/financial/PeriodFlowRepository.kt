package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Overview
import br.com.webbudget.server.domain.entities.financial.SuggestedGoals
import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.PERIOD_FLOW
import br.com.webbudget.server.infrastructure.repository.inYear
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.jooq.DSLContext
import org.jooq.DatePart
import org.jooq.Record
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.math.BigDecimal

@Repository
class PeriodFlowRepository(
    private val dsl: DSLContext
) {

    private val periodFlow = PERIOD_FLOW.`as`("period_flow")
    private val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")

    private val endingYear = DSL.extract(periodFlow.ENDING_AT, DatePart.YEAR)
    private val hasMovement = periodFlow.REVENUES.ne(BigDecimal.ZERO).or(periodFlow.EXPENSES.ne(BigDecimal.ZERO))

    fun findYears(): List<Int> = dsl.selectDistinct(endingYear)
        .from(periodFlow)
        .orderBy(endingYear)
        .fetch { record -> record.value1()!! }

    fun findAll(): List<Overview.PeriodFlow> = selectPeriodFlows()
        .orderBy(periodFlow.ENDING_AT, periodFlow.STARTING_AT)
        .fetch { record -> record.toPeriodFlow() }

    fun findByFinancialPeriod(financialPeriodId: Long): Overview.PeriodFlow = selectPeriodFlows()
        .where(periodFlow.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .fetchSingle()
        .toPeriodFlow()

    fun sumCardToPay(year: Int?): BigDecimal = dsl.select(DSL.sum(CARD_PURCHASES.VALUE))
        .from(CARD_PURCHASES)
        .join(INVOICES).on(INVOICES.ID.eq(CARD_PURCHASES.ID_INVOICE))
        .join(financialPeriods).on(financialPeriods.ID.eq(INVOICES.ID_FINANCIAL_PERIOD))
        .where(INVOICES.STATUS.ne(Invoice.Status.PAID.name).and(financialPeriods.ENDING_AT.inYear(year)))
        .fetchSingle()
        .value1() ?: BigDecimal.ZERO

    fun findSuggestedGoals(): SuggestedGoals {

        val flows = dsl.select(periodFlow.REVENUES, periodFlow.EXPENSES)
            .from(periodFlow)
            .where(hasMovement)
            .orderBy(periodFlow.ENDING_AT.desc(), periodFlow.ID_FINANCIAL_PERIOD.desc())
            .limit(SUGGESTION_WINDOW)
            .fetch()

        return SuggestedGoals(
            revenues = flows.map { it.value1()!! }.median(),
            expenses = flows.map { it.value2()!! }.median(),
            periods = flows.size
        )
    }

    private fun selectPeriodFlows() = dsl.select()
        .from(periodFlow)
        .join(financialPeriods).on(financialPeriods.ID.eq(periodFlow.ID_FINANCIAL_PERIOD))

    private fun Record.toPeriodFlow(): Overview.PeriodFlow {

        val flow = into(periodFlow)

        return Overview.PeriodFlow(
            financialPeriod = into(financialPeriods).toFinancialPeriodReference(),
            revenues = flow.revenues!!,
            expenses = flow.expenses!!,
            result = flow.result!!,
            recorded = flow.recorded!!
        )
    }

    companion object {
        private const val SUGGESTION_WINDOW = 6
    }
}
