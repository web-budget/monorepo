package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportSave
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_OPEN
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_COMPARTMENT_BALANCE_EXCEEDED
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_CREDITS_EXCEED_INVOICE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_NOT_READY
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_REIMBURSEMENT_VALUE_MISMATCH
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_WITH_PENDING_LINES
import br.com.webbudget.server.domain.services.financial.ImportInvoiceProjection
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnSaveValidation
import org.springframework.http.HttpStatus
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import java.math.BigDecimal

interface ImportSaveValidator : BusinessValidator<ImportSave>

@Component
@Order(0)
@OnSaveValidation
class ImportSaveStatusValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {
        if (value.import.status != Import.Status.READY) {
            throw DomainException.conflict(message = "The import is not a draft to save", error = IMPORT_NOT_READY)
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveFinancialPeriodValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {
        if (!value.import.financialPeriod.isOpen()) {
            throw DomainException("The financial period is not open", FINANCIAL_PERIOD_NOT_OPEN)
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveOpenInvoiceValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        if (value.import.card != null) {
            OpenInvoiceRule.validate(value.invoice)
        }
    }
}

@Component
@OnSaveValidation
class ImportSavePendingLinesValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        val pending = value.lines.count { it.pendingReasons().isNotEmpty() }

        if (pending > 0) {
            throw DomainException(
                "The import has lines to resolve",
                IMPORT_WITH_PENDING_LINES,
                mapOf("pending" to pending)
            )
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveCompartmentValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        val compartmentLines = value.lines
            .filter { it.action == ImportAction.COMPARTMENT && it.targetCompartment != null }
            .sortedWith(compareBy({ it.postedOn }, { it.position }))

        compartmentLines.forEach { ImportCompartmentOwnership.validate(it.targetCompartment!!, value.import) }

        val balances = mutableMapOf<Long, BigDecimal>()

        val exceeded = compartmentLines.filter { line ->

            val compartment = line.targetCompartment!!
            val current = balances.getOrDefault(compartment.id, compartment.balance)
            val resulting = current.add(line.value.negate())

            val refused = resulting.signum() < 0

            if (!refused) {
                balances[compartment.id] = resulting
            }

            refused
        }

        if (exceeded.isNotEmpty()) {
            throw DomainException(
                "The withdrawals exceed the balance of the compartments",
                IMPORT_COMPARTMENT_BALANCE_EXCEEDED,
                mapOf(
                    "lines" to exceeded.map { line ->
                        mapOf(
                            "id" to line.externalId,
                            "position" to line.position,
                            "postedOn" to line.postedOn,
                            "compartment" to line.targetCompartment!!.name,
                            "balance" to line.targetCompartment!!.balance
                        )
                    }
                ),
                HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveReimbursementLinkValidator : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        val mismatched = value.lines.any { line ->
            line.action == ImportAction.LINK &&
                line.link?.reimbursement == true &&
                line.link!!.value.compareTo(line.absoluteValue) != 0
        }

        if (mismatched) {
            throw DomainException("A reimbursement can only be linked to a credit of the same value", IMPORT_REIMBURSEMENT_VALUE_MISMATCH)
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveCreditsValidator(
    private val importInvoiceProjection: ImportInvoiceProjection
) : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        val invoice = value.invoice ?: return

        if (value.lines.none { it.isCredit && it.action == ImportAction.CREATE }) {
            return
        }

        val invoiceAfterSave = importInvoiceProjection.afterSave(invoice, value.lines)

        if (invoiceAfterSave.signum() <= 0) {
            throw DomainException(
                "The credits leave the invoice without a positive value",
                IMPORT_CREDITS_EXCEED_INVOICE,
                mapOf("invoiceAfterSave" to invoiceAfterSave),
                HttpStatus.UNPROCESSABLE_CONTENT
            )
        }
    }
}

@Component
@OnSaveValidation
class ImportSaveReimbursementValidator(
    private val importInvoiceProjection: ImportInvoiceProjection
) : ImportSaveValidator {

    override fun validate(value: ImportSave) {

        val reimbursement = value.import.reimbursement ?: return

        ImportReimbursementReferences.validate(reimbursement)

        val invoice = value.invoice ?: return

        ImportReimbursementCeiling.validate(reimbursement, importInvoiceProjection.afterSave(invoice, value.lines))
    }
}
