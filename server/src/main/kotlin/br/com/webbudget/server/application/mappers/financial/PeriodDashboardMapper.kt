package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.BudgetCostCenterView
import br.com.webbudget.server.application.payloads.financial.BudgetFiguresView
import br.com.webbudget.server.application.payloads.financial.BudgetLineView
import br.com.webbudget.server.application.payloads.financial.CardHistoryView
import br.com.webbudget.server.application.payloads.financial.FixedVsVariableView
import br.com.webbudget.server.application.payloads.financial.PeriodCardView
import br.com.webbudget.server.application.payloads.financial.PeriodDashboardPeriodView
import br.com.webbudget.server.application.payloads.financial.PeriodDashboardView
import br.com.webbudget.server.application.payloads.financial.PeriodGoalView
import br.com.webbudget.server.application.payloads.financial.PeriodGoalsView
import br.com.webbudget.server.application.payloads.financial.UpcomingItemView
import br.com.webbudget.server.application.payloads.financial.UpcomingPeriodView
import br.com.webbudget.server.application.payloads.financial.UpcomingView
import br.com.webbudget.server.domain.entities.financial.PeriodDashboard
import org.springframework.stereotype.Component

@Component
class PeriodDashboardMapper {

    fun mapToView(dashboard: PeriodDashboard): PeriodDashboardView = with(dashboard) {
        PeriodDashboardView(
            period = PeriodDashboardPeriodView(
                id = period.financialPeriod.externalId,
                name = period.financialPeriod.name,
                startingAt = period.financialPeriod.startingAt,
                endingAt = period.financialPeriod.endingAt,
                status = period.financialPeriod.status.name,
                current = current
            ),
            goals = PeriodGoalsView(
                revenues = PeriodGoalView(realized = goals.revenues.realized, goal = goals.revenues.goal),
                expenses = PeriodGoalView(realized = goals.expenses.realized, goal = goals.expenses.goal)
            ),
            fixedVsVariable = FixedVsVariableView(
                fixed = fixedVsVariable.fixed,
                variable = fixedVsVariable.variable,
                fixedShareOfRevenueGoal = fixedVsVariable.fixedShareOfRevenueGoal
            ),
            budget = budget.map { line ->
                BudgetLineView(
                    costCenter = BudgetCostCenterView(
                        id = line.costCenter.externalId,
                        name = line.costCenter.name,
                        parent = line.costCenter.parentExternalId
                    ),
                    expense = line.expense.toView(),
                    income = line.income.toView()
                )
            },
            upcoming = upcoming?.let { pending ->
                UpcomingView(
                    toReceive = pending.toReceive,
                    toPay = pending.toPay,
                    items = pending.items.map { item ->
                        UpcomingItemView(
                            id = item.id,
                            name = item.name,
                            type = item.type,
                            value = item.value,
                            estimated = item.estimated,
                            dueDate = item.dueDate,
                            financialPeriod = UpcomingPeriodView(id = item.financialPeriodId, name = item.financialPeriodName),
                            invoicePayment = item.invoicePayment,
                            overdue = item.overdue
                        )
                    }
                )
            },
            cards = cards.map { card ->
                PeriodCardView(
                    id = card.id,
                    name = card.name,
                    lastFourDigits = card.lastFourDigits,
                    invoiceId = card.invoiceId,
                    invoiceStatus = card.invoiceStatus,
                    purchases = card.purchases,
                    history = card.history.map { entry ->
                        CardHistoryView(
                            financialPeriod = UpcomingPeriodView(id = entry.financialPeriodId, name = entry.financialPeriodName),
                            purchases = entry.purchases
                        )
                    }
                )
            }
        )
    }

    private fun PeriodDashboard.BudgetFigures.toView(): BudgetFiguresView = BudgetFiguresView(
        budget = budget,
        used = used,
        suggested = suggested
    )
}
