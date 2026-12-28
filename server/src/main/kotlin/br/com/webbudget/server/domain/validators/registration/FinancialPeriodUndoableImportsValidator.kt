package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_WITH_UNDOABLE_IMPORTS
import br.com.webbudget.server.domain.services.financial.ImportSaveService
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(2)
@OnDeleteValidation
class FinancialPeriodUndoableImportsValidator(
    private val importSaveService: ImportSaveService
) : FinancialPeriodValidator {

    override fun validate(value: FinancialPeriod) {
        if (importSaveService.countUndoableByFinancialPeriod(value.id!!) > 0) {
            throw DomainException("A financial period with imports that can be undone can not be deleted", FINANCIAL_PERIOD_WITH_UNDOABLE_IMPORTS)
        }
    }
}
