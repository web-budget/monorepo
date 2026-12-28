package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportCompartment
import br.com.webbudget.server.domain.entities.financial.ImportReimbursement
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_COMPARTMENT_NOT_AVAILABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_REIMBURSEMENT_EXCEEDS_INVOICE
import org.springframework.http.HttpStatus
import java.math.BigDecimal

internal object ImportReimbursementReferences {

    fun validate(reimbursement: ImportReimbursement) {

        ClassificationRules.requireType(reimbursement.classification, Movement.Type.INCOME)
        ClassificationRules.requireActive(reimbursement.classification, reimbursement.costCenter)
    }
}

internal object ImportCompartmentOwnership {

    fun validate(compartment: ImportCompartment, import: Import) {
        if (compartment.walletId != import.wallet?.id) {
            throw DomainException(
                "The compartment does not belong to the wallet of the import",
                IMPORT_COMPARTMENT_NOT_AVAILABLE,
                status = HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}

internal object ImportReimbursementCeiling {

    fun validate(reimbursement: ImportReimbursement, invoiceAfterSave: BigDecimal) {

        if (reimbursement.value.compareTo(invoiceAfterSave) > 0) {
            throw DomainException(
                "The reimbursement is above the invoice after saving",
                IMPORT_REIMBURSEMENT_EXCEEDS_INVOICE,
                mapOf("value" to reimbursement.value, "invoiceAfterSave" to invoiceAfterSave),
                HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}
