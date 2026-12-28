package br.com.webbudget.server.domain.entities.financial

import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

enum class ImportCandidateKind { MOVEMENT, PURCHASE, TRANSFER, RECURRING, COMPARTMENT }

class ImportCandidate(
    val kind: ImportCandidateKind,
    val id: Long,
    val externalId: UUID,
    val name: String,
    val value: BigDecimal,
    val date: LocalDate? = null,
    val financialPeriod: FinancialPeriodReference? = null,
    val costCenter: CostCenterReference? = null,
    val classification: ClassificationReference? = null,
    val movementType: Movement.Type? = null,
    val invoicePayment: Boolean = false,
    val reimbursement: Boolean = false,
    val recurringId: Long? = null,
    val recurringCardId: Long? = null,
    val installment: Int? = null,
    val installments: Int? = null,
    val fromWalletId: Long? = null,
    val toWalletId: Long? = null,
    val estimated: Boolean = false
)

class ImportCompartment(
    val id: Long,
    val externalId: UUID,
    val name: String,
    val balance: BigDecimal,
    val walletId: Long
)
