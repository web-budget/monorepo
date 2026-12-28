package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_WITH_MOVEMENTS
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(3)
@OnDeleteValidation
class FinancialPeriodMovementsValidator(
    private val movementRepository: MovementRepository
) : FinancialPeriodValidator {

    override fun validate(value: FinancialPeriod) {
        if (movementRepository.existsByFinancialPeriod(value.id!!)) {
            throw DomainException("A financial period with movements can not be deleted", FINANCIAL_PERIOD_WITH_MOVEMENTS)
        }
    }
}
