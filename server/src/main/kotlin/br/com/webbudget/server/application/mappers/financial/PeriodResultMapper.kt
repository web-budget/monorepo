package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.AccumulatedView
import br.com.webbudget.server.application.payloads.financial.FinancialPeriodResultView
import br.com.webbudget.server.application.payloads.financial.PeriodResultView
import br.com.webbudget.server.application.payloads.financial.ProvisionalResultView
import br.com.webbudget.server.domain.entities.financial.Accumulated
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodResult
import br.com.webbudget.server.domain.entities.financial.PeriodResult
import org.springframework.stereotype.Component

@Component
class PeriodResultMapper {

    fun mapToView(result: FinancialPeriodResult): FinancialPeriodResultView = FinancialPeriodResultView(
        revenues = result.revenues,
        expenses = result.expenses,
        result = result.result,
        recorded = result.recorded,
        toPay = result.toPay,
        overdueExpenses = result.overdueExpenses,
        paidOnCard = result.paidOnCard
    )

    fun mapToView(periodResult: PeriodResult): PeriodResultView = PeriodResultView(
        id = periodResult.externalId!!,
        name = periodResult.financialPeriod.name,
        financialPeriod = periodResult.financialPeriod.toClosingView(),
        revenues = periodResult.revenues,
        expenses = periodResult.expenses,
        result = periodResult.result
    )

    fun mapToView(accumulated: Accumulated): AccumulatedView = AccumulatedView(
        recorded = accumulated.recorded,
        provisional = accumulated.provisional,
        accumulated = accumulated.accumulated,
        provisionalPeriods = accumulated.provisionalPeriods.map {
            ProvisionalResultView(it.financialPeriod.toClosingView(), it.result)
        }
    )
}
