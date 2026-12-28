package br.com.webbudget.server.application.payloads.registration

import br.com.webbudget.server.application.payloads.ErrorCodes.IS_OUT_OF_RANGE
import br.com.webbudget.server.application.payloads.ErrorCodes.MAX_CHARS
import br.com.webbudget.server.application.payloads.financial.RecurringLaunchView
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL_OR_BLANK
import br.com.webbudget.server.domain.entities.registration.FinancialPeriod.Status
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

data class FinancialPeriodCreateForm(
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    @field:Size(message = MAX_CHARS, max = 150)
    val name: String?,
    @field:NotNull(message = IS_NULL)
    var startingAt: LocalDate?,
    @field:NotNull(message = IS_NULL)
    var endingAt: LocalDate?,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val revenuesGoal: BigDecimal?,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val expensesGoal: BigDecimal?
)

data class FinancialPeriodUpdateForm(
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    @field:Size(message = MAX_CHARS, max = 150)
    val name: String?,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val revenuesGoal: BigDecimal?,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val expensesGoal: BigDecimal?
)

data class FinancialPeriodView(
    val id: UUID,
    val name: String,
    val startingAt: LocalDate,
    val endingAt: LocalDate,
    val status: String,
    val expired: Boolean,
    val reopenable: Boolean,
    val latest: Boolean,
    val undoableImports: Int?,
    val revenuesGoal: BigDecimal?,
    val expensesGoal: BigDecimal?
)

data class FinancialPeriodListView(
    val id: UUID,
    val name: String,
    val startingAt: LocalDate,
    val endingAt: LocalDate,
    val status: String,
    val expired: Boolean,
    val reopenable: Boolean,
    val revenuesGoal: BigDecimal?,
    val expensesGoal: BigDecimal?,
    @field:JsonInclude(JsonInclude.Include.ALWAYS)
    val result: BigDecimal?
)

enum class FinancialPeriodStatusFilter(val statuses: List<Status>) {
    OPEN(listOf(Status.OPEN)),
    CLOSED(listOf(Status.CLOSED)),
    ALL(Status.entries)
}

data class FinancialPeriodFilter(
    val filter: String?,
    val status: FinancialPeriodStatusFilter?
)

data class FinancialPeriodCreatedView(
    val recurringLaunch: RecurringLaunchView?
)

data class FinancialPeriodCountsView(
    val open: Int,
    val closed: Int,
    val total: Int
)
