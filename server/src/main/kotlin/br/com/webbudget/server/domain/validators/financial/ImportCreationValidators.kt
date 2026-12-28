package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FINANCIAL_PERIOD_NOT_OPEN
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_DRAFT_ALREADY_EXISTS
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_TARGET_REQUIRED
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INACTIVE_CARD
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INACTIVE_WALLET
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.infrastructure.repository.financial.ImportRepository
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import org.springframework.stereotype.Component

interface ImportValidator : BusinessValidator<Import>

@Component
@OnCreateValidation
class ImportTargetValidator : ImportValidator {

    override fun validate(value: Import) {
        if ((value.card == null) == (value.wallet == null)) {
            throw DomainException("An import needs exactly one of card and wallet", IMPORT_TARGET_REQUIRED)
        }
    }
}

@Component
@OnCreateValidation
class ImportFinancialPeriodValidator : ImportValidator {

    override fun validate(value: Import) {
        if (!value.financialPeriod.isOpen()) {
            throw DomainException("The financial period is not open", FINANCIAL_PERIOD_NOT_OPEN)
        }
    }
}

@Component
@OnCreateValidation
class ImportActiveTargetValidator : ImportValidator {

    override fun validate(value: Import) {

        if (value.card?.active == false) {
            throw DomainException("The card is inactive", INACTIVE_CARD)
        }

        if (value.wallet?.active == false) {
            throw DomainException("The wallet is inactive", INACTIVE_WALLET)
        }
    }
}

@Component
@OnCreateValidation
class ImportOpenInvoiceValidator(
    private val invoiceRepository: InvoiceRepository
) : ImportValidator {

    override fun validate(value: Import) {

        val card = value.card ?: return

        OpenInvoiceRule.validate(invoiceRepository.findByCardAndFinancialPeriod(card.id, value.financialPeriod.id))
    }
}

@Component
@OnCreateValidation
class ImportSingleDraftValidator(
    private val importRepository: ImportRepository
) : ImportValidator {

    override fun validate(value: Import) {
        if (importRepository.existsDraft(value.card?.id, value.wallet?.id, value.financialPeriod.id)) {
            throw DomainException.conflict(
                message = "There is already a draft for the destination and the period",
                error = IMPORT_DRAFT_ALREADY_EXISTS
            )
        }
    }
}
