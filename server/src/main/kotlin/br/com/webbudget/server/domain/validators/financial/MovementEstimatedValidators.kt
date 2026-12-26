package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.MOVEMENT_NOT_ESTIMATED
import br.com.webbudget.server.domain.validators.OnInformValueValidation
import br.com.webbudget.server.domain.validators.OnPayValidation
import org.springframework.stereotype.Component

@Component
@OnInformValueValidation
class MovementInformedValueValidator : MovementValidator {

    override fun validate(value: Movement) {
        if (!value.isPaid() && !value.estimated) {
            throw DomainException("Only an estimated movement takes an informed value", MOVEMENT_NOT_ESTIMATED)
        }
    }
}

@Component
@OnPayValidation
class MovementInformedPaymentValueValidator : MovementValidator {

    override fun validate(value: Movement) {
        if (!value.isPaid() && !value.estimated && value.payment!!.informedValue != null) {
            throw DomainException("Only an estimated movement takes a value on payment", MOVEMENT_NOT_ESTIMATED)
        }
    }
}
