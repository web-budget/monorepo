package br.com.webbudget.server.domain.entities.financial

import br.com.webbudget.server.domain.entities.PersistentEntity
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

class ImportLine(
    val import: Import,
    val position: Int,
    val postedOn: LocalDate,
    val value: BigDecimal,
    val fitId: String,
    val description: String,
    var name: String,
    var installment: Int?,
    var installments: Int?,
    val kind: OfxTransactionKind,
    var action: ImportAction = ImportAction.CREATE,
    var alreadyImported: Boolean = false,
    var alreadyRegistered: Boolean = false,
    var fromMemory: Boolean = false,
    var differentValue: Boolean = false,
    var costCenter: CostCenterReference? = null,
    var classification: ClassificationReference? = null,
    var targetWallet: WalletReference? = null,
    var targetCompartment: ImportCompartment? = null,
    var link: ImportCandidate? = null,
    var createdMovementId: Long? = null,
    var createdPurchaseId: Long? = null,
    var createdTransferId: Long? = null,
    var createdRecurringId: Long? = null,
    var createdCompartmentMovementId: Long? = null,
    var createdCompartmentMovementExternalId: UUID? = null,
    var compartmentName: String? = null,
    var previousValue: BigDecimal? = null,
    var previousEstimated: Boolean = false,
    var ignoreReason: String? = null,
    var ignoreReasonOn: LocalDate? = null,
    var created: List<ImportCandidate> = emptyList()
) : PersistentEntity() {

    val isCredit: Boolean
        get() = value.signum() > 0

    val absoluteValue: BigDecimal
        get() = value.abs()

    fun pendingReasons(): List<String> = when (action) {
        ImportAction.CREATE -> classificationReasons()
        ImportAction.CREATE_RECURRING -> classificationReasons()
        ImportAction.LINK, ImportAction.INVOICE_PAYMENT, ImportAction.LAUNCH_RECURRING ->
            if (link == null) listOf(LINK) else emptyList()
        ImportAction.TRANSFER -> if (targetWallet == null) listOf(WALLET) else emptyList()
        ImportAction.COMPARTMENT -> if (targetCompartment == null) listOf(COMPARTMENT) else emptyList()
        ImportAction.IGNORE -> emptyList()
    }

    fun allowedActions(): Set<ImportAction> = when {
        import.isCard && isCredit && kind == OfxTransactionKind.PAYMENT_RECEIVED -> setOf(ImportAction.IGNORE)
        import.isCard && isCredit -> setOf(ImportAction.CREATE, ImportAction.IGNORE)
        import.isCard -> setOf(
            ImportAction.CREATE,
            ImportAction.LINK,
            ImportAction.LAUNCH_RECURRING,
            ImportAction.CREATE_RECURRING,
            ImportAction.IGNORE
        )
        isCredit -> setOf(ImportAction.CREATE, ImportAction.LINK, ImportAction.COMPARTMENT, ImportAction.IGNORE)
        else -> setOf(
            ImportAction.CREATE,
            ImportAction.LINK,
            ImportAction.INVOICE_PAYMENT,
            ImportAction.TRANSFER,
            ImportAction.COMPARTMENT,
            ImportAction.IGNORE
        )
    }

    fun changedSomething(): Boolean = when (action) {
        ImportAction.IGNORE -> false
        ImportAction.LINK -> when (link?.kind) {
            ImportCandidateKind.TRANSFER -> false
            ImportCandidateKind.PURCHASE -> previousValue != null
            else -> true
        }
        else -> true
    }

    fun isSettledBy(payment: Payment, value: BigDecimal): Boolean =
        payment.paidOn == postedOn && payment.valuePaid.compareTo(value) == 0

    fun refreshDifferentValue() {
        differentValue = isLinkedToValue() && link!!.value.compareTo(absoluteValue) != 0
    }

    fun clearAction() {
        targetWallet = null
        targetCompartment = null
        link = null
        differentValue = false
    }

    private fun isLinkedToValue(): Boolean =
        link != null && (action == ImportAction.LINK || action == ImportAction.INVOICE_PAYMENT)

    private fun classificationReasons(): List<String> =
        listOfNotNull(
            if (costCenter == null) COST_CENTER else null,
            if (classification == null) CLASSIFICATION else null
        )

    companion object {
        const val COST_CENTER = "cost-center"
        const val CLASSIFICATION = "classification"
        const val LINK = "link"
        const val WALLET = "wallet"
        const val COMPARTMENT = "compartment"
        const val PAYMENT_RECEIVED = "payment-received"
        const val IOF_PAIR = "iof-pair"
        const val REFUND_PAIR = "refund-pair"
        const val CREDIT = "credit"
        const val ALREADY_IMPORTED = "already-imported"
        const val ALREADY_REGISTERED = "already-registered"
    }
}
