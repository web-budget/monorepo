package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.PeriodResult
import br.com.webbudget.server.domain.entities.registration.FinancialPeriod.Status
import br.com.webbudget.server.domain.validators.OnCloseValidation
import br.com.webbudget.server.domain.validators.OnReopenValidation
import br.com.webbudget.server.domain.validators.financial.FinancialPeriodClosingValidator
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.PeriodFlowRepository
import br.com.webbudget.server.infrastructure.repository.financial.PeriodResultRepository
import br.com.webbudget.server.infrastructure.repository.registration.FinancialPeriodRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional(readOnly = true)
class FinancialPeriodClosingService(
    private val periodFlowRepository: PeriodFlowRepository,
    private val invoiceRepository: InvoiceRepository,
    private val periodResultRepository: PeriodResultRepository,
    private val financialPeriodRepository: FinancialPeriodRepository,
    @OnCloseValidation
    private val closingValidators: List<FinancialPeriodClosingValidator>,
    @OnReopenValidation
    private val reopeningValidators: List<FinancialPeriodClosingValidator>
) {

    @Transactional
    fun close(financialPeriod: FinancialPeriodReference): PeriodResult {

        closingValidators.forEach { it.validate(financialPeriod) }

        invoiceRepository.closeEmptyAutomatically(financialPeriod.id)

        val periodFlow = periodFlowRepository.findByFinancialPeriod(financialPeriod.id)

        val periodResult = periodResultRepository.insert(
            PeriodResult(
                financialPeriod = financialPeriod,
                revenues = periodFlow.revenues,
                expenses = periodFlow.expenses
            )
        )

        financialPeriodRepository.updateStatus(financialPeriod.id, Status.OPEN, Status.CLOSED)

        return periodResult
    }

    @Transactional
    fun reopen(financialPeriod: FinancialPeriodReference) {

        reopeningValidators.forEach { it.validate(financialPeriod) }

        periodResultRepository.deleteByFinancialPeriod(financialPeriod.id)
        invoiceRepository.reopenClosedAutomatically(financialPeriod.id)
        financialPeriodRepository.updateStatus(financialPeriod.id, Status.CLOSED, Status.OPEN)
    }
}
