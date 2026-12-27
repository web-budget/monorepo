package br.com.webbudget.server.application.payloads.financial

import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NEGATIVE
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NOT_POSITIVE
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL_OR_BLANK
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_OUT_OF_RANGE
import br.com.webbudget.server.application.payloads.ErrorCodes.MAX_CHARS
import br.com.webbudget.server.application.payloads.NamedReferenceView
import br.com.webbudget.server.domain.entities.financial.Movement
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.PositiveOrZero
import jakarta.validation.constraints.Size
import org.springframework.format.annotation.DateTimeFormat
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

data class PaymentForm(
    val wallet: UUID?,
    val card: UUID?,
    val paidOn: LocalDate?,
    @field:PositiveOrZero(message = IS_NEGATIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val discount: BigDecimal?,
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?
)

data class BatchPaymentForm(
    val wallet: UUID?,
    val card: UUID?,
    val paidOn: LocalDate?,
    @field:NotEmpty(message = IS_NULL_OR_BLANK)
    @field:Valid
    val movements: List<BatchPaymentLineForm>?
)

data class BatchPaymentLineForm(
    @field:NotNull(message = IS_NULL)
    val id: UUID?,
    @field:PositiveOrZero(message = IS_NEGATIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val discount: BigDecimal?,
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?
)

data class MovementCreateForm(
    @field:Size(message = MAX_CHARS, max = 150)
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    val name: String?,
    @field:NotNull(message = IS_NULL)
    val type: Movement.Type?,
    @field:NotNull(message = IS_NULL)
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?,
    val dueDate: LocalDate?,
    @field:NotNull(message = IS_NULL)
    val financialPeriod: UUID?,
    @field:NotNull(message = IS_NULL)
    val classification: UUID?,
    @field:NotNull(message = IS_NULL)
    val costCenter: UUID?,
    val description: String?,
    @field:Valid
    val payment: PaymentForm?
)

data class MovementUpdateForm(
    @field:Size(message = MAX_CHARS, max = 150)
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    val name: String?,
    @field:NotNull(message = IS_NULL)
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?,
    val dueDate: LocalDate?,
    @field:NotNull(message = IS_NULL)
    val financialPeriod: UUID?,
    @field:NotNull(message = IS_NULL)
    val classification: UUID?,
    @field:NotNull(message = IS_NULL)
    val costCenter: UUID?,
    val description: String?
)

data class MovementValueForm(
    @field:NotNull(message = IS_NULL)
    @field:Positive(message = IS_NOT_POSITIVE)
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val value: BigDecimal?
)

data class MovementClassificationView(
    val id: UUID,
    val name: String,
    val type: String
)

data class MovementCostCenterView(
    val id: UUID,
    val name: String,
    val fullName: String
)

data class MovementFinancialPeriodView(
    val id: UUID,
    val name: String,
    val status: String,
    val expired: Boolean
)

data class PaymentCardView(
    val id: UUID,
    val name: String,
    val lastFourDigits: String
)

data class PaymentView(
    val paidOn: LocalDate,
    val value: BigDecimal,
    val discount: BigDecimal,
    val valuePaid: BigDecimal,
    val wallet: NamedReferenceView?,
    val card: PaymentCardView?,
    val invoice: InvoiceSummaryView? = null
)

data class MovementInvoiceView(
    val id: UUID,
    val status: String,
    val card: PaymentCardView
)

data class MovementView(
    val id: UUID,
    val name: String,
    val type: String,
    val value: BigDecimal,
    val estimated: Boolean,
    val dueDate: LocalDate,
    val status: String,
    val overdue: Boolean,
    val classification: MovementClassificationView?,
    val costCenter: MovementCostCenterView?,
    val financialPeriod: MovementFinancialPeriodView,
    val description: String? = null,
    val payment: PaymentView? = null,
    val invoice: MovementInvoiceView? = null,
    val recurringMovement: MovementRecurringView? = null,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val importReimbursement: MovementImportView? = null
)

data class MovementListView(
    val id: UUID,
    val name: String,
    val type: String,
    val value: BigDecimal,
    val dueDate: LocalDate,
    val status: String,
    val overdue: Boolean,
    val estimated: Boolean,
    val paymentMethod: String?,
    val classification: MovementClassificationView?,
    val costCenter: MovementCostCenterView?,
    val financialPeriod: MovementFinancialPeriodView,
    val invoicePayment: Boolean,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val importReimbursement: MovementImportView?
)

data class MovementFilter(
    val filter: String? = null,
    val type: Movement.Type? = null,
    val statuses: List<Movement.Status>? = null,
    val overdue: Boolean? = null,
    val classification: UUID? = null,
    val costCenter: UUID? = null,
    val financialPeriods: List<UUID>? = null,
    @param:DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    val dueFrom: LocalDate? = null,
    @param:DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    val dueTo: LocalDate? = null,
    val invoicePayments: Boolean? = null
)

data class FinancialPeriodResultView(
    val revenues: BigDecimal,
    val expenses: BigDecimal,
    val result: BigDecimal,
    val recorded: Boolean,
    val toPay: BigDecimal,
    val overdueExpenses: Int,
    val paidOnCard: BigDecimal
)

data class MovementImportView(
    val id: UUID,
    val fileName: String
)

data class MovementRecurringView(
    val id: UUID,
    val name: String,
    val card: PaymentCardView?
)

data class MovementMoveForm(
    val financialPeriod: UUID?
)

data class ClosingOpenMovementsView(
    val count: Int,
    val income: BigDecimal,
    val expense: BigDecimal
)

data class ClosingInvoiceView(
    val id: UUID,
    val card: PaymentCardView,
    val value: BigDecimal,
    val purchaseCount: Int,
    val status: String
)

data class ClosingPeriodView(
    val id: UUID,
    val name: String,
    val startingAt: LocalDate,
    val endingAt: LocalDate
)

data class ClosingSummaryView(
    val openMovements: ClosingOpenMovementsView,
    val invoices: List<ClosingInvoiceView>,
    val openInvoices: List<ClosingInvoiceView>,
    val emptyInvoices: List<ClosingInvoiceView>,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val nextOpenPeriod: ClosingPeriodView?,
    val targetPeriods: List<ClosingPeriodView>,
    val canClose: Boolean
)

data class MovementCountsView(
    val open: Int,
    val paid: Int,
    val total: Int
)
