package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.ClosingPeriodView
import br.com.webbudget.server.application.payloads.financial.OverviewAdjustmentsView
import br.com.webbudget.server.application.payloads.financial.OverviewCostOfLivingView
import br.com.webbudget.server.application.payloads.financial.OverviewGenericClassificationView
import br.com.webbudget.server.application.payloads.financial.OverviewGenericView
import br.com.webbudget.server.application.payloads.financial.OverviewInitialBalancesView
import br.com.webbudget.server.application.payloads.financial.OverviewPeriodView
import br.com.webbudget.server.application.payloads.financial.OverviewReliabilityView
import br.com.webbudget.server.application.payloads.financial.OverviewReserveView
import br.com.webbudget.server.application.payloads.financial.OverviewTotalsView
import br.com.webbudget.server.application.payloads.financial.OverviewView
import br.com.webbudget.server.application.payloads.financial.OverviewYearResultView
import br.com.webbudget.server.domain.entities.financial.Overview
import org.springframework.stereotype.Component

@Component
class OverviewMapper {

    fun mapToView(overview: Overview, cut: String): OverviewView = OverviewView(
        cut = cut,
        years = overview.years,
        totals = OverviewTotalsView(
            revenues = overview.totals.revenues,
            expenses = overview.totals.expenses,
            result = overview.totals.result,
            savingsRate = overview.totals.savingsRate,
            redPeriods = overview.totals.redPeriods,
            periodsWithMovement = overview.totals.periodsWithMovement,
            cardToPay = overview.totals.cardToPay
        ),
        resultByYear = overview.resultByYear.map { yearResult ->
            OverviewYearResultView(
                year = yearResult.year,
                revenues = yearResult.revenues,
                expenses = yearResult.expenses,
                result = yearResult.result,
                savingsRate = yearResult.savingsRate,
                provisional = yearResult.provisional
            )
        },
        periods = overview.periods.map { period ->
            OverviewPeriodView(
                financialPeriod = ClosingPeriodView(
                    id = period.financialPeriod.externalId,
                    name = period.financialPeriod.name,
                    startingAt = period.financialPeriod.startingAt,
                    endingAt = period.financialPeriod.endingAt
                ),
                revenues = period.revenues,
                expenses = period.expenses,
                result = period.result,
                recorded = period.recorded
            )
        },
        accumulated = overview.accumulated,
        costOfLiving = OverviewCostOfLivingView(
            value = overview.costOfLiving.value,
            basedOn = overview.costOfLiving.basedOn
        ),
        reserve = OverviewReserveView(
            current = overview.reserve.current,
            months = overview.reserve.months,
            ideal = overview.reserve.ideal
        ),
        reliability = OverviewReliabilityView(
            accumulated = overview.reliability.accumulated,
            balancesTotal = overview.reliability.balancesTotal,
            walletCount = overview.reliability.walletCount,
            difference = overview.reliability.difference,
            initialBalances = OverviewInitialBalancesView(
                total = overview.reliability.initialBalances.total,
                count = overview.reliability.initialBalances.count
            ),
            adjustmentsTotal = overview.reliability.adjustmentsTotal,
            residue = overview.reliability.residue,
            adjustments = OverviewAdjustmentsView(
                count = overview.reliability.adjustments.count,
                credited = overview.reliability.adjustments.credited,
                debited = overview.reliability.adjustments.debited
            ),
            generic = OverviewGenericView(
                value = overview.reliability.generic.value,
                total = overview.reliability.generic.total,
                classifications = overview.reliability.generic.classifications.map { classification ->
                    OverviewGenericClassificationView(id = classification.id, name = classification.name)
                }
            )
        )
    )
}
