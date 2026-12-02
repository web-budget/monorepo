package br.com.webbudget.server.domain.entities.financial

import br.com.webbudget.server.domain.entities.registration.Wallet
import java.math.BigDecimal
import java.time.LocalDate

class UpcomingInvoices(
    val total: BigDecimal,
    val shortfall: BigDecimal,
    val until: LocalDate,
    val invoices: List<Invoice>
)

class WalletBalanceSummary(
    val wallets: List<Wallet>,
    val upcomingInvoices: Map<Long, UpcomingInvoices>,
    val currentBalance: BigDecimal,
    val compartmentsBalance: BigDecimal,
    val totalBalance: BigDecimal,
    val shortfallCount: Int
)
