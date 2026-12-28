package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.MovementMove
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.entities.financial.WalletEntry.Direction
import br.com.webbudget.server.domain.entities.financial.WalletEntry.Origin
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.BATCH_PAYMENT_REFUSED
import br.com.webbudget.server.domain.validators.OnBatchPayInvoiceValidation
import br.com.webbudget.server.domain.validators.OnBatchPayValidation
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnInformValueValidation
import br.com.webbudget.server.domain.validators.OnMoveValidation
import br.com.webbudget.server.domain.validators.OnPayValidation
import br.com.webbudget.server.domain.validators.OnUndoPaymentValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import br.com.webbudget.server.domain.validators.financial.BatchPaymentValidator
import br.com.webbudget.server.domain.validators.financial.MovementMoveValidator
import br.com.webbudget.server.domain.validators.financial.MovementValidator
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.financial.PaymentRepository
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.util.UUID

@Service
@Transactional(readOnly = true)
class MovementService(
    private val walletLedger: WalletLedger,
    private val movementRepository: MovementRepository,
    private val paymentRepository: PaymentRepository,
    private val invoiceRepository: InvoiceRepository,
    private val cardPurchaseService: CardPurchaseService,
    @OnCreateValidation
    private val creationValidators: List<MovementValidator>,
    @OnUpdateValidation
    private val updateValidators: List<MovementValidator>,
    @OnDeleteValidation
    private val deletionValidators: List<MovementValidator>,
    @OnPayValidation
    private val paymentValidators: List<MovementValidator>,
    @OnBatchPayValidation
    private val batchPaymentValidators: List<BatchPaymentValidator>,
    @OnBatchPayValidation
    private val batchPaymentLineValidators: List<MovementValidator>,
    @OnBatchPayInvoiceValidation
    private val batchPaymentInvoiceValidators: List<MovementValidator>,
    @OnMoveValidation
    private val moveValidators: List<MovementValidator>,
    @OnMoveValidation
    private val moveTargetValidators: List<MovementMoveValidator>,
    @OnUndoPaymentValidation
    private val undoPaymentValidators: List<MovementValidator>,
    @OnInformValueValidation
    private val informValueValidators: List<MovementValidator>
) {

    private val batchLineValidators = batchPaymentLineValidators + paymentValidators + batchPaymentInvoiceValidators

    @Transactional
    fun create(movement: Movement, payment: Payment? = null): UUID {

        creationValidators.forEach { it.validate(movement) }

        val created = movementRepository.insert(movement)

        if (payment != null) {
            pay(created, payment)
        }

        return created.externalId!!
    }

    @Transactional
    fun update(movement: Movement, target: FinancialPeriodReference = movement.financialPeriod): Movement {

        updateValidators.forEach { it.validate(movement) }

        if (target.id != movement.financialPeriod.id) {
            moveTargetValidators.forEach { it.validate(MovementMove(movement, target)) }
            movement.financialPeriod = target
        }

        return movementRepository.update(movement)
    }

    @Transactional
    fun informValue(movement: Movement, value: BigDecimal): Movement {

        informValueValidators.forEach { it.validate(movement) }

        movement.value = value
        movement.estimated = false

        return movementRepository.update(movement)
    }

    @Transactional
    fun delete(movement: Movement) = deleteAll(listOf(movement))

    @Transactional
    fun deleteAll(movements: List<Movement>) {

        movements.forEach { movement -> deletionValidators.forEach { it.validate(movement) } }

        movementRepository.deleteAll(movements)

        movements.mapNotNull { it.invoice }
            .forEach { invoiceRepository.updateStatus(it.id!!, Invoice.Status.CLOSED, Invoice.Status.OPEN) }
    }

    @Transactional
    fun pay(movement: Movement, payment: Payment, cardInvoice: Invoice? = null): Movement {

        attach(movement, payment)

        paymentValidators.forEach { it.validate(movement) }

        return settle(movement, payment, cardInvoice)
    }

    @Transactional
    fun payAll(lines: List<Pair<Movement, Payment>>): List<Movement> {

        batchPaymentValidators.forEach { validator -> validator.validate(lines.map { it.first }) }

        val refusals = lines.mapNotNull { (movement, payment) ->
            attach(movement, payment)
            refusalOf(movement)?.let { error -> mapOf("id" to movement.externalId, "error" to error) }
        }

        if (refusals.isNotEmpty()) {
            throw DomainException(
                "The batch payment has refused movements, nothing was paid",
                BATCH_PAYMENT_REFUSED,
                mapOf("lines" to refusals),
                HttpStatus.UNPROCESSABLE_CONTENT
            )
        }

        return lines.map { (movement, payment) -> settle(movement, payment) }
    }

    @Transactional
    fun move(movement: Movement, target: FinancialPeriodReference): Movement {

        moveValidators.forEach { it.validate(movement) }
        moveTargetValidators.forEach { it.validate(MovementMove(movement, target)) }

        movement.financialPeriod = target

        return movementRepository.update(movement)
    }

    @Transactional
    fun undoPayment(movement: Movement): Movement {

        undoPaymentValidators.forEach { it.validate(movement) }

        val payment = movement.payment!!

        paymentRepository.deleteByMovement(movement.id!!)

        movement.status = Movement.Status.OPEN
        movement.payment = null
        movementRepository.update(movement)

        if (payment.card != null) {
            cardPurchaseService.deleteFromMovement(movement)
        } else {
            walletLedger.post(
                walletId = payment.wallet!!.id,
                direction = if (movement.type == Movement.Type.INCOME) Direction.DEBIT else Direction.CREDIT,
                origin = Origin.REVERSAL,
                value = payment.valuePaid,
                name = movement.statementName(),
                movementId = movement.id,
                financialPeriodId = movement.financialPeriod.id
            )
        }

        movement.invoice?.let {
            invoiceRepository.updateStatus(it.id!!, Invoice.Status.PAID, Invoice.Status.CLOSED)
            it.status = Invoice.Status.CLOSED
        }

        return movement
    }

    @Transactional
    fun undoPaymentRestoring(movement: Movement, previousValue: BigDecimal?, previousEstimated: Boolean): Movement {

        val reopened = undoPayment(movement)

        if (previousValue == null) {
            return reopened
        }

        reopened.value = previousValue
        reopened.estimated = previousEstimated

        return movementRepository.update(reopened)
    }

    private fun attach(movement: Movement, payment: Payment) {
        if (movement.estimated) {
            payment.informedValue?.let { movement.value = it }
        }
        payment.value = movement.value
        movement.payment = payment
    }

    private fun refusalOf(movement: Movement): String? = try {
        batchLineValidators.forEach { it.validate(movement) }
        null
    } catch (exception: DomainException) {
        exception.error
    }

    private fun settle(movement: Movement, payment: Payment, cardInvoice: Invoice? = null): Movement {

        paymentRepository.insert(movement.id!!, payment)

        movement.status = Movement.Status.PAID
        movement.estimated = false
        movementRepository.update(movement)

        if (payment.card != null) {
            cardPurchaseService.createFromMovement(movement, payment, cardInvoice)
        } else {
            walletLedger.post(
                walletId = payment.wallet!!.id,
                direction = if (movement.type == Movement.Type.INCOME) Direction.CREDIT else Direction.DEBIT,
                origin = when {
                    movement.isInvoicePayment() -> Origin.INVOICE_PAYMENT
                    movement.type == Movement.Type.INCOME -> Origin.INCOME
                    else -> Origin.EXPENSE
                },
                value = payment.valuePaid,
                name = movement.statementName(),
                movementId = movement.id,
                financialPeriodId = movement.financialPeriod.id
            )
        }

        movement.invoice?.let {
            invoiceRepository.updateStatus(it.id!!, Invoice.Status.CLOSED, Invoice.Status.PAID)
            it.status = Invoice.Status.PAID
        }

        return movement
    }
}
