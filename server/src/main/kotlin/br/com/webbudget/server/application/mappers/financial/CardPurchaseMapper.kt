package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.CardPurchaseCreateForm
import br.com.webbudget.server.application.payloads.financial.CardPurchaseListView
import br.com.webbudget.server.application.payloads.financial.CardPurchaseUpdateForm
import br.com.webbudget.server.application.payloads.financial.CardPurchaseView
import br.com.webbudget.server.application.payloads.financial.InvoicePaymentView
import br.com.webbudget.server.application.payloads.financial.InvoiceSummaryView
import br.com.webbudget.server.application.payloads.financial.InvoiceView
import br.com.webbudget.server.application.payloads.financial.PurchaseRecurringView
import br.com.webbudget.server.domain.entities.financial.CardPurchase
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.PurchaseRecurring
import br.com.webbudget.server.domain.exceptions.orNotFound
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import org.springframework.stereotype.Component
import java.time.LocalDate

@Component
class CardPurchaseMapper(
    private val movementReferenceRepository: MovementReferenceRepository
) {

    fun mapToView(purchase: CardPurchase): CardPurchaseView = CardPurchaseView(
        id = purchase.externalId!!,
        name = purchase.name,
        purchasedOn = purchase.purchasedOn,
        value = purchase.value,
        card = purchase.card.toView(),
        invoice = mapToSummary(purchase.invoice!!),
        financialPeriod = purchase.financialPeriod.toView(LocalDate.now()),
        classification = purchase.classification.toView(),
        costCenter = purchase.costCenter.toView(),
        movement = purchase.movementExternalId,
        recurringMovement = purchase.recurring?.let { mapToRecurringView(it) }
    )

    fun mapToListView(purchase: CardPurchase): CardPurchaseListView = CardPurchaseListView(
        id = purchase.externalId!!,
        name = purchase.name,
        purchasedOn = purchase.purchasedOn,
        value = purchase.value,
        card = purchase.card.toView(),
        invoice = mapToSummary(purchase.invoice!!),
        recurringMovement = purchase.recurring?.let { mapToRecurringView(it) },
        classification = purchase.classification.toView(),
        costCenter = purchase.costCenter.toView()
    )

    fun mapToView(invoice: Invoice): InvoiceView = InvoiceView(
        id = invoice.externalId!!,
        status = invoice.status.name,
        value = invoice.value,
        purchaseCount = invoice.purchaseCount,
        dueDate = invoice.payment?.dueDate,
        card = invoice.card.toView(),
        financialPeriod = invoice.financialPeriod.toView(LocalDate.now()),
        payment = invoice.payment?.let { InvoicePaymentView(it.externalId, it.name, it.value) }
    )

    fun mapToDomain(form: CardPurchaseCreateForm): CardPurchase = CardPurchase(
        name = form.name!!,
        purchasedOn = form.purchasedOn ?: LocalDate.now(),
        value = form.value!!,
        classification = movementReferenceRepository.findClassification(form.classification!!)
            .orNotFound(),
        costCenter = movementReferenceRepository.findCostCenter(form.costCenter!!)
            .orNotFound(),
        card = movementReferenceRepository.findCard(form.card!!).orNotFound(),
        financialPeriod = movementReferenceRepository.findFinancialPeriod(form.financialPeriod!!)
            .orNotFound()
    )

    fun mapToDomain(form: CardPurchaseUpdateForm, purchase: CardPurchase): CardPurchase = purchase.apply {
        this.name = form.name!!
        this.purchasedOn = form.purchasedOn ?: this.purchasedOn
        this.changeAmount(form.value!!)
        this.classification = movementReferenceRepository.findClassification(form.classification!!)
            .orNotFound()
        this.costCenter = movementReferenceRepository.findCostCenter(form.costCenter!!)
            .orNotFound()
    }

    private fun mapToRecurringView(recurring: PurchaseRecurring) =
        PurchaseRecurringView(recurring.externalId, recurring.name, recurring.installment, recurring.installments)

    private fun mapToSummary(invoice: Invoice) = InvoiceSummaryView(invoice.externalId!!, invoice.status.name)
}
