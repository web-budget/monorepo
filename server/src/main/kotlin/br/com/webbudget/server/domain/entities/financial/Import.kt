package br.com.webbudget.server.domain.entities.financial

import br.com.webbudget.server.domain.entities.PersistentEntity
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime

class Import(
    val financialPeriod: FinancialPeriodReference,
    val card: CardReference?,
    val wallet: WalletReference?,
    val fileName: String,
    var fileType: OfxStatementType? = null,
    var startingOn: LocalDate? = null,
    var endingOn: LocalDate? = null,
    var ledgerBalance: BigDecimal? = null,
    var ledgerBalanceOn: LocalDate? = null,
    var status: Status = Status.PROCESSING,
    var error: String? = null,
    var savedOn: LocalDateTime? = null,
    var undoneOn: LocalDateTime? = null,
    var reimbursement: ImportReimbursement? = null
) : PersistentEntity() {

    val target: Target
        get() = if (card != null) Target.CARD else Target.WALLET

    val isCard: Boolean
        get() = target == Target.CARD

    val expectedFileType: OfxStatementType
        get() = if (isCard) OfxStatementType.CREDIT_CARD else OfxStatementType.BANK_ACCOUNT

    fun defaultReimbursementName(): String = "Reembolso da fatura ${card!!.name}, ${Movement.statementMonth(financialPeriod)}"

    enum class Target { CARD, WALLET }

    enum class Status { PROCESSING, READY, FAILED, SAVED, UNDONE }
}

class ImportReimbursement(
    val name: String,
    val value: BigDecimal,
    val costCenter: CostCenterReference,
    val classification: ClassificationReference,
    var movementId: Long? = null
)

enum class ImportAction {
    CREATE,
    LINK,
    LAUNCH_RECURRING,
    CREATE_RECURRING,
    INVOICE_PAYMENT,
    TRANSFER,
    COMPARTMENT,
    IGNORE
}
