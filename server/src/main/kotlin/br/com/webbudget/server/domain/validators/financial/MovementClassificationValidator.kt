package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import org.springframework.stereotype.Component

@Component
@OnCreateValidation
@OnUpdateValidation
class MovementClassificationValidator : MovementValidator {

    override fun validate(value: Movement) {

        if (value.isInvoicePayment()) {
            return
        }

        ClassificationRules.requireType(value.classification!!, value.type)
        ClassificationRules.requireActive(value.classification, value.costCenter!!)
    }
}
