package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.ClosingPeriodView
import br.com.webbudget.server.application.payloads.financial.MovementClassificationView
import br.com.webbudget.server.application.payloads.financial.MovementCostCenterView
import br.com.webbudget.server.application.payloads.financial.MovementFinancialPeriodView
import br.com.webbudget.server.application.payloads.financial.PaymentCardView
import br.com.webbudget.server.application.payloads.financial.PaymentWalletView
import br.com.webbudget.server.domain.entities.financial.CardReference
import br.com.webbudget.server.domain.entities.financial.ClassificationReference
import br.com.webbudget.server.domain.entities.financial.CostCenterReference
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.WalletReference
import java.time.LocalDate

internal fun ClassificationReference.toView() = MovementClassificationView(externalId, name, type.name)

internal fun CostCenterReference.toView() = MovementCostCenterView(externalId, name, fullName)

internal fun CardReference.toView() = PaymentCardView(externalId, name, lastFourDigits)

internal fun WalletReference.toView() = PaymentWalletView(externalId, name)

internal fun FinancialPeriodReference.toView(today: LocalDate) = MovementFinancialPeriodView(
    id = externalId,
    name = name,
    status = status.name,
    expired = isExpired(today)
)

internal fun FinancialPeriodReference.toClosingView() = ClosingPeriodView(externalId, name, startingAt, endingAt)
