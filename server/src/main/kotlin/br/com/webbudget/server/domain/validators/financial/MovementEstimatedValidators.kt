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

    override fun validate(value: Movement) = requireEstimated(value)
}

@Component
@OnPayValidation
class MovementInformedPaymentValueValidator : MovementValidator {

    override fun validate(value: Movement) {
        if (value.payment!!.informedValue != null) {
            requireEstimated(value)
        }
    }
}

private fun requireEstimated(movement: Movement) {
    if (!movement.isPaid() && !movement.estimated) {
        throw DomainException("Only an estimated movement takes an informed value", MOVEMENT_NOT_ESTIMATED)
    }
}
