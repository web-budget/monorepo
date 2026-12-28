package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_WITH_MOVED_LAUNCHES
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.infrastructure.repository.financial.RecurringLaunchRepository
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(4)
@OnDeleteValidation
class FinancialPeriodMovedLaunchesValidator(
    private val recurringLaunchRepository: RecurringLaunchRepository
) : FinancialPeriodValidator {

    override fun validate(value: FinancialPeriod) {
        if (recurringLaunchRepository.existsMovedFromFinancialPeriod(value.id!!)) {
            throw DomainException("A financial period with recurring launches moved to another period can not be deleted", FINANCIAL_PERIOD_WITH_MOVED_LAUNCHES)
        }
    }
}
