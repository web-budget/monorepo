package br.com.webbudget.server.application.payloads.financial

import br.com.webbudget.server.application.payloads.ErrorCodes.IS_EMPTY
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NOT_POSITIVE
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL_OR_BLANK
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_OUT_OF_RANGE
import br.com.webbudget.server.application.payloads.ErrorCodes.MAX_CHARS
import br.com.webbudget.server.application.payloads.ErrorCodes.MAX_ITEMS
import br.com.webbudget.server.application.payloads.NamedReferenceView
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.annotation.JsonUnwrapped
import jakarta.validation.Valid
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

data class ImportCreatedView(
    val id: UUID
)

data class ImportListView(
    val id: UUID,
    val fileName: String,
    val target: String,
    val card: PaymentCardView?,
    val wallet: NamedReferenceView?,
    val financialPeriod: MovementFinancialPeriodView,
    val status: String,
    val error: String?,
    val lines: Int,
    val pending: Int,
    val createdOn: LocalDateTime,
    val savedOn: LocalDateTime?,
    val undoneOn: LocalDateTime?
)

data class ImportCountsView(
    val processing: Int,
    val ready: Int,
    val failed: Int,
    val saved: Int,
    val undone: Int,
    val total: Int
)

data class ImportLineTotalsView(
    val lines: Int,
    val pending: Int,
    val ignored: Int,
    val byAction: Map<ImportAction, Int>
)

data class ImportResultView(
    val created: Int,
    val linked: Int,
    val linkedTransfers: Int,
    val recurring: Int,
    val transfers: Int,
    val compartments: Int,
    val ignored: Int
)

data class ImportCandidateView(
    val kind: ImportCandidateKind,
    val id: UUID,
    val name: String,
    val value: BigDecimal,
    val date: LocalDate?,
    val financialPeriod: MovementFinancialPeriodView?,
    val costCenter: MovementCostCenterView?,
    val classification: MovementClassificationView?,
    val recurring: Boolean,
    val installment: Int?,
    val installments: Int?
)

data class ImportBlockerView(
    val reason: String,
    val position: Int?,
    val name: String?,
    val compartment: String?,
    val value: BigDecimal?
)

data class ImportWarningsView(
    val unlinkedRecurring: List<ImportCandidateView>,
    val fileTotal: BigDecimal?,
    val afterSave: BigDecimal,
    val ledgerBalance: BigDecimal?,
    val currentBalance: BigDecimal?,
    val ignoredCredits: BigDecimal,
    val totalAfterSave: BigDecimal?
)

data class ImportView(
    val id: UUID,
    val fileName: String,
    val target: String,
    val card: PaymentCardView?,
    val wallet: ImportWalletView?,
    val financialPeriod: MovementFinancialPeriodView,
    val status: String,
    val error: String?,
    val fileType: String?,
    val startingOn: LocalDate?,
    val endingOn: LocalDate?,
    val ledgerBalance: BigDecimal?,
    val ledgerBalanceOn: LocalDate?,
    val createdOn: LocalDateTime,
    val lastUpdate: LocalDateTime?,
    val savedOn: LocalDateTime?,
    val undoneOn: LocalDateTime?,
    val totals: ImportLineTotalsView,
    val result: ImportResultView,
    val warnings: ImportWarningsView,
    val undoBlockers: List<ImportBlockerView>,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val reimbursement: ImportReimbursementView?,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val reimbursementDefaults: ImportReimbursementDefaultsView?
)

data class ImportReimbursementMovementView(
    val id: UUID,
    val status: String
)

enum class ImportReimbursementState { OPEN, PAID, DELETED }

data class ImportReimbursementView(
    val name: String,
    val value: BigDecimal,
    val costCenter: MovementCostCenterView,
    val classification: MovementClassificationView,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val movement: ImportReimbursementMovementView?,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val state: ImportReimbursementState?
)

data class ImportReimbursementDefaultsView(
    val name: String,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val costCenter: MovementCostCenterView?,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val classification: MovementClassificationView?
)

data class ImportWalletView(
    val id: UUID,
    val name: String,
    val compartmentCount: Int
)

data class ImportLineCompartmentView(
    val id: UUID,
    val name: String,
    val balance: BigDecimal
)

data class ImportIgnoreReasonView(
    val code: String,
    val date: LocalDate?
)

data class ImportLineView(
    val id: UUID,
    val position: Int,
    val postedOn: LocalDate,
    val value: BigDecimal,
    val description: String,
    val name: String,
    val installment: Int?,
    val installments: Int?,
    val kind: String,
    val action: ImportAction,
    val allowedActions: Set<ImportAction>,
    val alreadyImported: Boolean,
    val alreadyRegistered: Boolean,
    val fromMemory: Boolean,
    val differentValue: Boolean,
    val costCenter: MovementCostCenterView?,
    val classification: MovementClassificationView?,
    val wallet: NamedReferenceView?,
    val compartment: ImportLineCompartmentView?,
    val compartmentMovement: UUID?,
    val compartmentName: String?,
    val link: ImportCandidateView?,
    val created: List<ImportCandidateView>,
    val ignoreReason: ImportIgnoreReasonView?,
    val pending: List<String>
)

data class ImportLineUpdateView(
    @get:JsonUnwrapped
    val line: ImportLineView,
    val propagatedLines: Int
)

data class ImportFilter(
    val filter: String? = null,
    val statuses: List<Import.Status>? = null,
    val target: Import.Target? = null,
    val card: UUID? = null,
    val wallet: UUID? = null,
    val financialPeriod: UUID? = null
)

data class ImportLineFilter(
    val filter: String? = null,
    val pending: Boolean? = null,
    val actions: List<ImportAction>? = null
)

data class ImportLinkForm(
    @field:NotNull(message = IS_NULL)
    val kind: ImportCandidateKind?,
    @field:NotNull(message = IS_NULL)
    val id: UUID?
)

data class ImportLineUpdateForm(
    @field:Size(message = MAX_CHARS, max = 150)
    val name: String? = null,
    val action: ImportAction? = null,
    val costCenter: UUID? = null,
    val classification: UUID? = null,
    val wallet: UUID? = null,
    val compartment: UUID? = null,
    @field:Valid
    val link: ImportLinkForm? = null,
    val installment: Int? = null,
    val installments: Int? = null,
    val openEnded: Boolean? = null
)

data class ImportReimbursementForm(
    @field:Size(message = MAX_CHARS, max = 150)
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    val name: String?,
    @field:NotNull(message = IS_NULL)
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?,
    @field:NotNull(message = IS_NULL)
    val costCenter: UUID?,
    @field:NotNull(message = IS_NULL)
    val classification: UUID?
)

data class ImportLinesBatchForm(
    @field:NotEmpty(message = IS_EMPTY)
    @field:Size(message = MAX_ITEMS, max = 5000)
    val lines: List<UUID>?,
    val action: ImportAction? = null,
    val costCenter: UUID? = null,
    val classification: UUID? = null
)
