package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.RecurringLaunch
import br.com.webbudget.server.domain.entities.financial.RecurringMovement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_OPEN
import br.com.webbudget.server.domain.exceptions.ErrorCodes.LAUNCH_QUANTITY_OUT_OF_RANGE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.LAUNCH_VALUE_ONLY_FOR_VARIABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.RECURRING_MOVEMENT_FINISHED
import br.com.webbudget.server.domain.exceptions.ErrorCodes.RECURRING_MOVEMENT_INACTIVE
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnLaunchExtraValidation
import br.com.webbudget.server.domain.validators.OnLaunchValidation
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

interface RecurringLaunchPeriodValidator : BusinessValidator<FinancialPeriodReference>

interface RecurringLaunchValidator : BusinessValidator<RecurringLaunch>

@Component
@OnLaunchValidation
@OnLaunchExtraValidation
class RecurringLaunchOpenPeriodValidator : RecurringLaunchPeriodValidator {

    override fun validate(value: FinancialPeriodReference) {
        if (!value.isOpen()) {
            throw DomainException("The financial period is not open", FINANCIAL_PERIOD_NOT_OPEN)
        }
    }
}

@Component
@Order(0)
@OnLaunchExtraValidation
class RecurringLaunchActiveValidator : RecurringLaunchValidator {

    override fun validate(value: RecurringLaunch) {
        if (!value.recurringMovement.active) {
            throw DomainException("The recurring movement is inactive", RECURRING_MOVEMENT_INACTIVE)
        }
    }
}

@Component
@Order(1)
@OnLaunchExtraValidation
class RecurringLaunchUnfinishedValidator : RecurringLaunchValidator {

    override fun validate(value: RecurringLaunch) {
        if (value.recurringMovement.finished) {
            throw DomainException("The recurring movement is finished", RECURRING_MOVEMENT_FINISHED)
        }
    }
}

@Component
@Order(2)
@OnLaunchValidation
@OnLaunchExtraValidation
class RecurringLaunchValueValidator : RecurringLaunchValidator {

    override fun validate(value: RecurringLaunch) {
        if (value.value != null && value.recurringMovement.valueKind != RecurringMovement.ValueKind.VARIABLE) {
            throw DomainException("Only a variable recurring movement takes a value", LAUNCH_VALUE_ONLY_FOR_VARIABLE)
        }
    }
}

@Component
@Order(3)
@OnLaunchExtraValidation
class RecurringLaunchQuantityValidator : RecurringLaunchValidator {

    override fun validate(value: RecurringLaunch) {
        if (value.quantity !in 1..value.recurringMovement.maxExtraLaunches()) {
            throw DomainException("The quantity is out of the allowed range", LAUNCH_QUANTITY_OUT_OF_RANGE)
        }
    }
}
