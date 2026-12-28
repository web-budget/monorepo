package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.ClassificationReference
import br.com.webbudget.server.domain.entities.financial.CostCenterReference
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.CLASSIFICATION_TYPE_MISMATCH
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INACTIVE_CLASSIFICATION
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INACTIVE_COST_CENTER

object ClassificationRules {

    fun requireType(classification: ClassificationReference, type: Movement.Type) {
        if (classification.type != type) {
            throw DomainException("The classification does not have the expected type", CLASSIFICATION_TYPE_MISMATCH)
        }
    }

    fun requireActive(classification: ClassificationReference?, costCenter: CostCenterReference?) {

        if (classification?.active == false) {
            throw DomainException("The classification is not active", INACTIVE_CLASSIFICATION)
        }

        if (costCenter?.active == false) {
            throw DomainException("The cost center is not active", INACTIVE_COST_CENTER)
        }
    }
}
