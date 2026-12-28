package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.entities.registration.FinancialPeriod.Status.OPEN
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_OPEN
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import br.com.webbudget.server.infrastructure.repository.registration.FinancialPeriodRepository
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(0)
@OnUpdateValidation
@OnDeleteValidation
class FinancialPeriodStateValidator(
    private val financialPeriodRepository: FinancialPeriodRepository
) : FinancialPeriodValidator {

    override fun validate(value: FinancialPeriod) {
        if (!financialPeriodRepository.existsByExternalIdAndStatusIn(value.externalId!!, listOf(OPEN))) {
            throw DomainException("You can not delete or update non open periods", FINANCIAL_PERIOD_NOT_OPEN)
        }
    }
}
