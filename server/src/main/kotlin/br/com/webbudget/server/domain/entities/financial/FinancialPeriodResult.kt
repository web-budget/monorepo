package br.com.webbudget.server.domain.entities.financial

import java.math.BigDecimal

class FinancialPeriodResult(
    val revenues: BigDecimal,
    val expenses: BigDecimal,
    val result: BigDecimal,
    val recorded: Boolean,
    val toPay: BigDecimal = BigDecimal.ZERO,
    val overdueExpenses: Int = 0,
    val paidOnCard: BigDecimal = BigDecimal.ZERO
) {

    companion object {
        fun recorded(periodResult: PeriodResult) = FinancialPeriodResult(
            revenues = periodResult.revenues,
            expenses = periodResult.expenses,
            result = periodResult.result,
            recorded = true
        )
    }
}
