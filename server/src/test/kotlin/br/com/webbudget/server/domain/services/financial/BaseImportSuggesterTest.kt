package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.CardReference
import br.com.webbudget.server.domain.entities.financial.ClassificationReference
import br.com.webbudget.server.domain.entities.financial.CostCenterReference
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSuggestionContext
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.domain.entities.financial.WalletReference
import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs

abstract class BaseImportSuggesterTest {

    protected val suggester = ImportSuggester()

    protected val period = FinancialPeriodReference(
        1, UUID.randomUUID(), "Period", LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30), FinancialPeriodReference.Status.OPEN
    )
    protected val card = CardReference(1, UUID.randomUUID(), "Card", "1234", true, 10)
    protected val wallet = WalletReference(1, UUID.randomUUID(), "Wallet", true, BigDecimal("100.00"))
    protected val otherWallet = WalletReference(2, UUID.randomUUID(), "Other wallet", true, BigDecimal.ZERO)
    protected val inactiveWallet = WalletReference(3, UUID.randomUUID(), "Inactive wallet", false, BigDecimal.ZERO)
    protected val costCenter = CostCenterReference(1, UUID.randomUUID(), "Home", "Home", true)
    protected val expenseClassification = ClassificationReference(1, UUID.randomUUID(), "Market", Movement.Type.EXPENSE, true)
    protected val incomeClassification = ClassificationReference(2, UUID.randomUUID(), "Salary", Movement.Type.INCOME, true)

    protected val cardImport = Import(period, card, null, "card.ofx")
    protected val walletImport = Import(period, null, wallet, "account.ofx")

    protected fun fullScanPairing(transactions: List<OfxTransaction>, taken: Set<Int>): Map<Int, Int> {

        val pairs = taken.associateWith { it }.toMutableMap()

        transactions.withIndex()
            .filter { it.value.amount.signum() > 0 && it.value.kind != OfxTransactionKind.PAYMENT_RECEIVED && it.index !in taken }
            .forEach { refund ->

                val purchase = transactions.withIndex()
                    .filter {
                        it.value.amount.signum() < 0 && it.index !in pairs && it.value.amount.abs().compareTo(refund.value.amount) == 0
                    }
                    .minWithOrNull(
                        compareBy<IndexedValue<OfxTransaction>> {
                            if (ImportNameMemory.normalize(it.value.name) == ImportNameMemory.normalize(refund.value.name)) 0 else 1
                        }.thenBy { abs(ChronoUnit.DAYS.between(it.value.postedOn, refund.value.postedOn)) }
                    )

                if (purchase != null) {
                    pairs[refund.index] = purchase.index
                    pairs[purchase.index] = refund.index
                }
            }

        return pairs
    }

    protected fun estimate(id: Long, month: Int, value: String = "100.00") = movement(
        id,
        "Water company",
        value,
        recurringId = 7,
        estimated = true,
        financialPeriod = FinancialPeriodReference(
            month.toLong(),
            UUID.randomUUID(),
            "Period $month",
            LocalDate.of(2026, month, 1),
            LocalDate.of(2026, month, 1).plusMonths(1).minusDays(1),
            FinancialPeriodReference.Status.OPEN
        )
    )

    protected fun context(
        importedBefore: List<ImportedLine> = emptyList(),
        memories: Map<String, ImportNameMemory> = emptyMap(),
        movements: List<ImportCandidate> = emptyList(),
        purchases: List<ImportCandidate> = emptyList(),
        invoicePayments: List<ImportCandidate> = emptyList(),
        transfers: List<ImportCandidate> = emptyList(),
        recurringMovements: List<ImportCandidate> = emptyList()
    ) = ImportSuggestionContext(importedBefore, memories, movements, purchases, invoicePayments, transfers, recurringMovements)

    protected fun memories(vararg memories: ImportNameMemory): Map<String, ImportNameMemory> =
        memories.associateBy { it.normalizedName }

    protected fun memory(
        name: String,
        action: ImportAction,
        recurringId: Long? = null,
        wallet: WalletReference? = null,
        displayName: String? = null
    ) = ImportNameMemory(
        target = Import.Target.CARD,
        normalizedName = ImportNameMemory.normalize(name),
        action = action,
        costCenter = costCenter,
        classification = expenseClassification,
        wallet = wallet,
        recurringId = recurringId,
        displayName = displayName
    )

    protected fun transaction(
        fitId: String,
        amount: String,
        memo: String,
        installment: Int? = null,
        installments: Int? = null,
        kind: OfxTransactionKind = OfxTransactionKind.REGULAR,
        date: LocalDate = LocalDate.of(2026, 11, 1)
    ) = OfxTransaction(
        postedOn = date,
        amount = BigDecimal(amount),
        fitId = fitId,
        memo = memo,
        name = memo,
        derivedName = memo,
        installment = installment,
        installments = installments,
        kind = kind
    )

    protected fun candidate(
        kind: ImportCandidateKind,
        id: Long,
        name: String,
        value: String,
        installment: Int? = null,
        installments: Int? = null
    ) = ImportCandidate(
        kind = kind,
        id = id,
        externalId = UUID.randomUUID(),
        name = name,
        value = BigDecimal(value),
        installment = installment,
        installments = installments
    )

    protected fun movement(
        id: Long,
        name: String,
        value: String,
        recurringId: Long?,
        recurringCardId: Long? = null,
        installment: Int? = null,
        installments: Int? = null,
        type: Movement.Type = Movement.Type.EXPENSE,
        reimbursement: Boolean = false,
        estimated: Boolean = false,
        financialPeriod: FinancialPeriodReference? = period
    ) = ImportCandidate(
        kind = ImportCandidateKind.MOVEMENT,
        id = id,
        externalId = UUID.randomUUID(),
        name = name,
        value = BigDecimal(value),
        movementType = type,
        reimbursement = reimbursement,
        recurringId = recurringId,
        recurringCardId = recurringCardId,
        installment = installment,
        installments = installments,
        estimated = estimated,
        financialPeriod = financialPeriod
    )

    protected fun transfer(id: Long, value: String, from: Long, to: Long, date: LocalDate) = ImportCandidate(
        kind = ImportCandidateKind.TRANSFER,
        id = id,
        externalId = UUID.randomUUID(),
        name = "Transfer",
        value = BigDecimal(value),
        date = date,
        fromWalletId = from,
        toWalletId = to
    )
}
