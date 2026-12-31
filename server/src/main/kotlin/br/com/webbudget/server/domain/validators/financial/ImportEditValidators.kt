package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportReimbursementChange
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.RecurringMovement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_ACTION_NOT_ALLOWED
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_NOT_EDITABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_REIMBURSEMENT_NOT_ALLOWED
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INACTIVE_WALLET
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVALID_INSTALLMENTS
import br.com.webbudget.server.domain.exceptions.ErrorCodes.TRANSFER_BETWEEN_SAME_WALLET
import br.com.webbudget.server.domain.services.financial.ImportInvoiceProjection
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import br.com.webbudget.server.infrastructure.repository.financial.ImportLineRepository
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import org.springframework.http.HttpStatus
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

interface ImportLineValidator : BusinessValidator<ImportLine>

@Component
@OnUpdateValidation
class ImportLineEditableValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {
        if (value.import.status != Import.Status.READY) {
            throw DomainException.conflict(message = "The import is not a draft to edit", error = IMPORT_NOT_EDITABLE)
        }
    }
}

@Component
@OnUpdateValidation
class ImportLineActionValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {
        if (value.action !in value.allowedActions()) {
            throw DomainException("The action is not allowed for this destination and line", IMPORT_ACTION_NOT_ALLOWED)
        }
    }
}

@Component
@OnUpdateValidation
class ImportLineClassificationValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {

        val expectedType = if (value.isCredit && !value.import.isCard) Movement.Type.INCOME else Movement.Type.EXPENSE

        value.classification?.let { ClassificationRules.requireType(it, expectedType) }
        ClassificationRules.requireActive(value.classification, value.costCenter)
    }
}

@Component
@OnUpdateValidation
class ImportLineInstallmentsValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {

        val installment = value.installment
        val installments = value.installments

        if (value.action == ImportAction.CREATE_RECURRING && installments != null && installments > RecurringMovement.MAX_INSTALLMENTS) {
            throw DomainException("The installments of the line are above the limit", INVALID_INSTALLMENTS)
        }

        val consistent = if (installment == null || installments == null) {
            installment == null && installments == null
        } else {
            installment in 1..installments
        }

        if (!consistent) {
            throw DomainException("The installments of the line are invalid", INVALID_INSTALLMENTS)
        }
    }
}

@Component
@OnUpdateValidation
class ImportLineTransferWalletValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {

        val wallet = value.targetWallet ?: return

        if (value.action != ImportAction.TRANSFER) {
            throw DomainException("Only a transfer takes a destination wallet", IMPORT_ACTION_NOT_ALLOWED)
        }

        if (wallet.id == value.import.wallet?.id) {
            throw DomainException("The transfer wallets must differ", TRANSFER_BETWEEN_SAME_WALLET)
        }

        if (!wallet.active) {
            throw DomainException("The wallet is inactive", INACTIVE_WALLET)
        }
    }
}

@Component
@OnUpdateValidation
class ImportLineCompartmentValidator : ImportLineValidator {

    override fun validate(value: ImportLine) {

        val compartment = value.targetCompartment ?: return

        if (value.action != ImportAction.COMPARTMENT) {
            throw DomainException("Only a compartment action takes a compartment", IMPORT_ACTION_NOT_ALLOWED)
        }

        ImportCompartmentOwnership.validate(compartment, value.import)
    }
}

interface ImportReimbursementValidator : BusinessValidator<ImportReimbursementChange>

@Component
@Order(0)
@OnUpdateValidation
@OnDeleteValidation
class ImportReimbursementEditableValidator : ImportReimbursementValidator {

    override fun validate(value: ImportReimbursementChange) {
        if (value.import.status != Import.Status.READY) {
            throw DomainException(
                "The import is not a draft to edit",
                IMPORT_NOT_EDITABLE,
                status = HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}

@Component
@Order(1)
@OnUpdateValidation
@OnDeleteValidation
class ImportReimbursementTargetValidator : ImportReimbursementValidator {

    override fun validate(value: ImportReimbursementChange) {
        if (!value.import.isCard) {
            throw DomainException(
                "Only the import of a card statement takes a reimbursement",
                IMPORT_REIMBURSEMENT_NOT_ALLOWED,
                status = HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}

@Component
@Order(2)
@OnUpdateValidation
class ImportReimbursementReferencesValidator : ImportReimbursementValidator {

    override fun validate(value: ImportReimbursementChange) {
        ImportReimbursementReferences.validate(value.reimbursement!!)
    }
}

@Component
@Order(3)
@OnUpdateValidation
class ImportReimbursementValueValidator(
    private val invoiceRepository: InvoiceRepository,
    private val importLineRepository: ImportLineRepository,
    private val importInvoiceProjection: ImportInvoiceProjection
) : ImportReimbursementValidator {

    override fun validate(value: ImportReimbursementChange) {

        val import = value.import

        val invoice = invoiceRepository.findByCardAndFinancialPeriod(import.card!!.id, import.financialPeriod.id) ?: return

        ImportReimbursementCeiling.validate(
            value.reimbursement!!,
            importInvoiceProjection.afterSave(invoice, importLineRepository.findAll(import))
        )
    }
}
