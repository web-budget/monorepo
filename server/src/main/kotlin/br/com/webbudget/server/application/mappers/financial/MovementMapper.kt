package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.BatchPaymentForm
import br.com.webbudget.server.application.payloads.financial.InvoiceSummaryView
import br.com.webbudget.server.application.payloads.financial.MovementClassificationView
import br.com.webbudget.server.application.payloads.financial.MovementCostCenterView
import br.com.webbudget.server.application.payloads.financial.MovementCreateForm
import br.com.webbudget.server.application.payloads.financial.MovementFinancialPeriodView
import br.com.webbudget.server.application.payloads.financial.MovementImportView
import br.com.webbudget.server.application.payloads.financial.MovementInvoiceView
import br.com.webbudget.server.application.payloads.financial.ClosingInvoiceView
import br.com.webbudget.server.application.payloads.financial.ClosingOpenMovementsView
import br.com.webbudget.server.application.payloads.financial.ClosingPeriodView
import br.com.webbudget.server.application.payloads.financial.ClosingSummaryView
import br.com.webbudget.server.application.payloads.financial.MovementListView
import br.com.webbudget.server.application.payloads.financial.MovementMoveForm
import br.com.webbudget.server.application.payloads.financial.MovementRecurringView
import br.com.webbudget.server.application.payloads.financial.MovementUpdateForm
import br.com.webbudget.server.application.payloads.financial.MovementView
import br.com.webbudget.server.application.payloads.financial.PaymentCardView
import br.com.webbudget.server.application.payloads.financial.PaymentForm
import br.com.webbudget.server.application.payloads.financial.PaymentView
import br.com.webbudget.server.application.payloads.financial.PaymentWalletView
import br.com.webbudget.server.domain.entities.financial.ClosingSummary
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.NO_OPEN_PERIOD_AFTER
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.time.LocalDate

@Component
class MovementMapper(
    private val movementReferenceRepository: MovementReferenceRepository,
    private val invoiceRepository: InvoiceRepository
) {

    fun mapToView(movement: Movement): MovementView {

        val today = LocalDate.now()

        return MovementView(
            id = movement.externalId!!,
            name = movement.name,
            type = movement.type.name,
            value = movement.value,
            estimated = movement.estimated,
            dueDate = movement.dueDate,
            status = movement.status.name,
            overdue = movement.isOverdue(today),
            classification = mapToClassificationView(movement),
            costCenter = mapToCostCenterView(movement),
            financialPeriod = mapToPeriodView(movement.financialPeriod, today),
            description = movement.description,
            payment = movement.payment?.let { mapToPaymentView(it, movement) },
            invoice = movement.invoice?.let {
                MovementInvoiceView(it.externalId!!, it.status.name, PaymentCardView(it.card.externalId, it.card.name, it.card.lastFourDigits))
            },
            recurringMovement = movement.recurringMovement?.let {
                MovementRecurringView(it.externalId, it.name, it.card?.let { card -> PaymentCardView(card.externalId, card.name, card.lastFourDigits) })
            },
            importReimbursement = mapToImportView(movement)
        )
    }

    fun mapToListView(movement: Movement): MovementListView {

        val today = LocalDate.now()

        return MovementListView(
            id = movement.externalId!!,
            name = movement.name,
            type = movement.type.name,
            value = movement.value,
            dueDate = movement.dueDate,
            status = movement.status.name,
            overdue = movement.isOverdue(today),
            estimated = movement.estimated,
            paymentMethod = movement.payment?.method?.name,
            classification = mapToClassificationView(movement),
            costCenter = mapToCostCenterView(movement),
            financialPeriod = mapToPeriodView(movement.financialPeriod, today),
            invoicePayment = movement.isInvoicePayment(),
            importReimbursement = mapToImportView(movement)
        )
    }

    fun mapToDomain(form: MovementCreateForm): Movement = Movement(
        name = form.name!!,
        type = form.type!!,
        value = form.value!!,
        dueDate = form.dueDate ?: LocalDate.now(),
        classification = movementReferenceRepository.findClassification(form.classification!!)
            ?: throw ResourceNotFoundException(),
        costCenter = movementReferenceRepository.findCostCenter(form.costCenter!!)
            ?: throw ResourceNotFoundException(),
        financialPeriod = movementReferenceRepository.findFinancialPeriod(form.financialPeriod!!)
            ?: throw ResourceNotFoundException(),
        description = form.description
    )

    fun mapToDomain(form: MovementUpdateForm, movement: Movement): Movement = movement.apply {
        this.name = form.name!!
        if (form.value!!.compareTo(this.value) != 0) {
            this.estimated = false
        }
        this.value = form.value
        this.dueDate = form.dueDate ?: this.dueDate
        this.classification = movementReferenceRepository.findClassification(form.classification!!)
            ?: throw ResourceNotFoundException()
        this.costCenter = movementReferenceRepository.findCostCenter(form.costCenter!!)
            ?: throw ResourceNotFoundException()
        this.description = form.description
    }

    fun mapToDomain(form: PaymentForm): Payment = Payment(
        wallet = form.wallet?.let { movementReferenceRepository.findWallet(it) ?: throw ResourceNotFoundException() },
        paidOn = form.paidOn ?: LocalDate.now(),
        discount = form.discount ?: BigDecimal.ZERO,
        card = form.card?.let { movementReferenceRepository.findCard(it) ?: throw ResourceNotFoundException() },
        informedValue = form.value
    )

    fun mapToPayments(form: BatchPaymentForm): List<Payment> {

        val wallet = form.wallet?.let { movementReferenceRepository.findWallet(it) ?: throw ResourceNotFoundException() }
        val card = form.card?.let { movementReferenceRepository.findCard(it) ?: throw ResourceNotFoundException() }
        val paidOn = form.paidOn ?: LocalDate.now()

        return form.movements!!.map { line ->
            Payment(
                wallet = wallet,
                paidOn = paidOn,
                discount = line.discount ?: BigDecimal.ZERO,
                card = card,
                informedValue = line.value
            )
        }
    }

    fun mapToTarget(form: MovementUpdateForm): FinancialPeriodReference =
        movementReferenceRepository.findFinancialPeriod(form.financialPeriod!!) ?: throw ResourceNotFoundException()

    fun mapToTarget(form: MovementMoveForm?, movement: Movement): FinancialPeriodReference {

        val requested = form?.financialPeriod

        if (requested != null) {
            return movementReferenceRepository.findFinancialPeriod(requested) ?: throw ResourceNotFoundException()
        }

        return movementReferenceRepository.findNextOpenFinancialPeriod(movement.financialPeriod.endingAt)
            ?: throw DomainException("There is no open financial period after the one of the movement", NO_OPEN_PERIOD_AFTER)
    }

    fun mapToView(summary: ClosingSummary): ClosingSummaryView {

        val income = summary.openMovements[Movement.Type.INCOME]
        val expense = summary.openMovements[Movement.Type.EXPENSE]

        return ClosingSummaryView(
            openMovements = ClosingOpenMovementsView(
                count = (income?.count ?: 0) + (expense?.count ?: 0),
                income = income?.value ?: BigDecimal.ZERO,
                expense = expense?.value ?: BigDecimal.ZERO
            ),
            invoices = summary.invoices.map { mapToInvoiceView(it) },
            openInvoices = summary.openInvoices.map { mapToInvoiceView(it) },
            emptyInvoices = summary.emptyInvoices.map { mapToInvoiceView(it) },
            nextOpenPeriod = summary.nextOpenPeriod?.let { mapToClosingPeriodView(it) },
            targetPeriods = summary.targetPeriods.map { mapToClosingPeriodView(it) },
            canClose = summary.canClose
        )
    }

    private fun mapToInvoiceView(invoice: Invoice) = ClosingInvoiceView(
        id = invoice.externalId!!,
        card = PaymentCardView(invoice.card.externalId, invoice.card.name, invoice.card.lastFourDigits),
        value = invoice.value,
        purchaseCount = invoice.purchaseCount,
        status = invoice.status.name
    )

    private fun mapToClosingPeriodView(period: FinancialPeriodReference) =
        ClosingPeriodView(period.externalId, period.name, period.startingAt, period.endingAt)

    private fun mapToImportView(movement: Movement) = movement.importReimbursement?.let { MovementImportView(it.externalId, it.fileName) }

    private fun mapToClassificationView(movement: Movement) = movement.classification?.let {
        MovementClassificationView(it.externalId, it.name, it.type.name)
    }

    private fun mapToCostCenterView(movement: Movement) = movement.costCenter?.let {
        MovementCostCenterView(it.externalId, it.name, it.fullName)
    }

    private fun mapToPeriodView(period: FinancialPeriodReference, today: LocalDate) = MovementFinancialPeriodView(
        id = period.externalId,
        name = period.name,
        status = period.status.name,
        expired = period.isExpired(today)
    )

    private fun mapToPaymentView(payment: Payment, movement: Movement) = PaymentView(
        paidOn = payment.paidOn,
        value = payment.value,
        discount = payment.discount,
        valuePaid = payment.valuePaid,
        wallet = payment.wallet?.let { PaymentWalletView(it.externalId, it.name) },
        card = payment.card?.let { PaymentCardView(it.externalId, it.name, it.lastFourDigits) },
        invoice = payment.card?.let { card ->
            (payment.invoice ?: invoiceRepository.findByCardAndFinancialPeriod(card.id, movement.financialPeriod.id))
                ?.let { InvoiceSummaryView(it.externalId!!, it.status.name) }
        }
    )
}
