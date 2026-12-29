package br.com.webbudget.server.domain.entities.financial

import java.math.BigDecimal
import java.time.LocalDate

enum class OfxStatementType {
    CREDIT_CARD,
    BANK_ACCOUNT
}

enum class OfxTransactionKind {
    REGULAR,
    PAYMENT_RECEIVED,
    INTERNATIONAL_PURCHASE_FEE,
    INTERNATIONAL_PURCHASE_FEE_REFUND,
    INVOICE_PAYMENT
}

data class OfxLedgerBalance(
    val amount: BigDecimal,
    val asOf: LocalDate?
)

data class OfxTransaction(
    val postedOn: LocalDate,
    val amount: BigDecimal,
    val fitId: String,
    val memo: String,
    val name: String,
    val derivedName: String,
    val installment: Int?,
    val installments: Int?,
    val kind: OfxTransactionKind
)

data class OfxStatement(
    val type: OfxStatementType,
    val startedOn: LocalDate?,
    val endedOn: LocalDate?,
    val ledgerBalance: OfxLedgerBalance?,
    val transactions: List<OfxTransaction>
)
