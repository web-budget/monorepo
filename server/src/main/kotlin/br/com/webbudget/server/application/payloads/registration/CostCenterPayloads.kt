package br.com.webbudget.server.application.payloads.registration

import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_NULL_OR_BLANK
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_OUT_OF_RANGE
import br.com.webbudget.server.application.payloads.ErrorCodes.MAX_CHARS
import br.com.webbudget.server.application.payloads.StatusFilter
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.util.UUID

data class CostCenterCreateForm(
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    @field:Size(message = MAX_CHARS, max = 150)
    val name: String?,
    val description: String? = null,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val incomeBudget: BigDecimal? = null,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val expenseBudget: BigDecimal? = null,
    val parentCostCenter: UUID? = null
)

data class CostCenterUpdateForm(
    @field:NotBlank(message = IS_NULL_OR_BLANK)
    @field:Size(message = MAX_CHARS, max = 150)
    val name: String?,
    @field:NotNull(message = IS_NULL)
    var active: Boolean?,
    val description: String?,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val incomeBudget: BigDecimal? = null,
    @field:Digits(integer = 13, fraction = 10, message = IS_OUT_OF_RANGE)
    val expenseBudget: BigDecimal? = null,
    val parentCostCenter: UUID? = null
)

data class CostCenterView(
    val id: UUID,
    val name: String,
    val active: Boolean,
    val description: String? = null,
    val incomeBudget: BigDecimal? = null,
    val expenseBudget: BigDecimal? = null,
    val parentCostCenter: CostCenterListView? = null
)

data class CostCenterListView(
    val id: UUID,
    val name: String,
    val fullName: String,
    val active: Boolean,
    val incomeBudget: BigDecimal? = null,
    val expenseBudget: BigDecimal? = null
)

data class CostCenterFilter(
    val filter: String?,
    val status: StatusFilter?
)
