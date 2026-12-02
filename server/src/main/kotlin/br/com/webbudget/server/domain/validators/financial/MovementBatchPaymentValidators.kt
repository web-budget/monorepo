package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.BATCH_PAYMENT_DUPLICATED_MOVEMENT
import br.com.webbudget.server.domain.exceptions.ErrorCodes.BATCH_PAYMENT_MIXED_TYPES
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVOICE_PAYMENT_NOT_BATCHABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.NO_OPEN_INVOICE
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnBatchPayInvoiceValidation
import br.com.webbudget.server.domain.validators.OnBatchPayValidation
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

interface BatchPaymentValidator : BusinessValidator<List<Movement>>

@Component
@OnBatchPayValidation
@Order(0)
class BatchPaymentDuplicatedMovementValidator : BatchPaymentValidator {

    override fun validate(value: List<Movement>) {
        if (value.map { it.externalId }.distinct().size != value.size) {
            throw DomainException("A movement can appear only once in a batch payment", BATCH_PAYMENT_DUPLICATED_MOVEMENT)
        }
    }
}

@Component
@OnBatchPayValidation
@Order(1)
class BatchPaymentMixedTypesValidator : BatchPaymentValidator {

    override fun validate(value: List<Movement>) {
        if (value.map { it.type }.distinct().size > 1) {
            throw DomainException("A batch payment can not mix expenses and revenues", BATCH_PAYMENT_MIXED_TYPES)
        }
    }
}

@Component
@OnBatchPayValidation
class MovementInvoicePaymentNotBatchableValidator : MovementValidator {

    override fun validate(value: Movement) {
        if (value.isInvoicePayment()) {
            throw DomainException("The payment of an invoice can not be paid in a batch", INVOICE_PAYMENT_NOT_BATCHABLE)
        }
    }
}

@Component
@OnBatchPayInvoiceValidation
class MovementCardOpenInvoiceValidator(
    private val invoiceRepository: InvoiceRepository
) : MovementValidator {

    override fun validate(value: Movement) {

        val card = value.payment!!.card ?: return

        val invoice = invoiceRepository.findByCardAndFinancialPeriod(card.id, value.financialPeriod.id)

        if (invoice?.isOpen() != true) {
            throw DomainException("The card has no open invoice in the financial period", NO_OPEN_INVOICE)
        }
    }
}
