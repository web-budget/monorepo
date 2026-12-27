package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Overview
import br.com.webbudget.server.domain.services.administration.InstanceSettingsService
import br.com.webbudget.server.infrastructure.repository.financial.PeriodFlowRepository
import br.com.webbudget.server.infrastructure.repository.financial.ReliabilityRepository
import br.com.webbudget.server.infrastructure.repository.registration.CompartmentRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.math.RoundingMode

@Service
@Transactional(readOnly = true)
class OverviewService(
    private val periodFlowRepository: PeriodFlowRepository,
    private val reliabilityRepository: ReliabilityRepository,
    private val compartmentRepository: CompartmentRepository,
    private val accumulatedService: AccumulatedService,
    private val instanceSettingsService: InstanceSettingsService
) {

    fun overview(year: Int?): Overview {

        val periodFlows = periodFlowRepository.findAll()
        val periodsOfTheCut = periodFlows.filter { year == null || it.year == year }

        val accumulated = accumulatedService.accumulate(periodFlows).accumulated
        val costOfLiving = reliabilityRepository.medianExpenseOfClosedPeriods()
        val months = instanceSettingsService.reserveMonths()
        val walletBalances = reliabilityRepository.sumWalletTotals()
        val adjustments = reliabilityRepository.summarizeAdjustments(year)
        val expenses = reliabilityRepository.sumExpenses(year)

        return Overview(
            years = periodFlows.map { it.year }.distinct(),
            totals = totals(periodsOfTheCut, periodFlowRepository.sumCardToPay(year)),
            resultByYear = resultByYear(periodFlows),
            periods = periodsOfTheCut,
            accumulated = accumulated,
            costOfLiving = costOfLiving,
            reserve = Overview.Reserve(
                current = compartmentRepository.sumReserveBalance(),
                months = months,
                ideal = costOfLiving.value?.multiply(months.toBigDecimal())?.setScale(MONEY_SCALE, RoundingMode.HALF_UP)
            ),
            reliability = Overview.Reliability(
                accumulated = accumulated,
                balancesTotal = walletBalances.total,
                walletCount = walletBalances.count,
                initialBalances = adjustments.initialBalances,
                adjustmentsTotal = adjustments.total,
                adjustments = adjustments.ofTheYear,
                generic = Overview.Generic(
                    value = expenses.generic,
                    total = expenses.total,
                    classifications = reliabilityRepository.findGenericClassifications()
                )
            )
        )
    }

    private fun totals(periodFlows: List<Overview.PeriodFlow>, cardToPay: BigDecimal): Overview.Totals {

        val withMovement = periodFlows.filter { it.hasMovement }

        return Overview.Totals(
            revenues = periodFlows.sumOf { it.revenues },
            expenses = periodFlows.sumOf { it.expenses },
            redPeriods = withMovement.count { it.result.signum() < 0 },
            periodsWithMovement = withMovement.size,
            cardToPay = cardToPay
        )
    }

    private fun resultByYear(periodFlows: List<Overview.PeriodFlow>): List<Overview.YearResult> = periodFlows
        .groupBy { it.year }
        .filterValues { flowsOfTheYear -> flowsOfTheYear.any { it.hasMovement } }
        .map { (year, flowsOfTheYear) ->
            Overview.YearResult(
                year = year,
                revenues = flowsOfTheYear.sumOf { it.revenues },
                expenses = flowsOfTheYear.sumOf { it.expenses },
                provisional = flowsOfTheYear.any { it.financialPeriod.isOpen() }
            )
        }

    companion object {
        private const val MONEY_SCALE = 2
    }
}
