package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_LATEST
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.infrastructure.repository.registration.FinancialPeriodRepository
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(1)
@OnDeleteValidation
class FinancialPeriodLatestValidator(
    private val financialPeriodRepository: FinancialPeriodRepository
) : FinancialPeriodValidator {

    override fun validate(value: FinancialPeriod) {
        if (!value.isLatest(financialPeriodRepository.findLastStartingAt())) {
            throw DomainException("Only the latest financial period can be deleted", FINANCIAL_PERIOD_NOT_LATEST)
        }
    }
}
