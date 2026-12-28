package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodResult
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.PeriodFlowRepository
import br.com.webbudget.server.infrastructure.repository.financial.PeriodResultRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate

@Service
@Transactional(readOnly = true)
class FinancialPeriodResultService(
    private val movementRepository: MovementRepository,
    private val periodFlowRepository: PeriodFlowRepository,
    private val periodResultRepository: PeriodResultRepository
) {

    fun resultOf(financialPeriod: FinancialPeriodReference, today: LocalDate): FinancialPeriodResult {

        val recorded = periodResultRepository.findByFinancialPeriod(financialPeriod.id)

        if (recorded != null) {
            return FinancialPeriodResult.recorded(recorded)
        }

        val periodFlow = periodFlowRepository.findByFinancialPeriod(financialPeriod.id)
        val open = movementRepository.sumOpenExpenses(financialPeriod.id, today)

        return FinancialPeriodResult(
            revenues = periodFlow.revenues,
            expenses = periodFlow.expenses,
            result = periodFlow.result,
            recorded = false,
            toPay = open.total,
            overdueExpenses = open.overdueCount,
            paidOnCard = movementRepository.sumPaidOnCard(financialPeriod.id)
        )
    }
}
