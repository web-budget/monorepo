package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.PaymentSchedule
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.PAYMENT_DATE_IN_FUTURE
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnPayValidation
import org.springframework.stereotype.Component

interface PaymentScheduleValidator : BusinessValidator<PaymentSchedule>

@Component
@OnPayValidation
class PaymentDateValidator : PaymentScheduleValidator {

    override fun validate(value: PaymentSchedule) {
        if (value.paidOn.isAfter(value.today)) {
            throw DomainException("The payment date can not be in the future", PAYMENT_DATE_IN_FUTURE)
        }
    }
}
