package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.UpcomingInvoices
import br.com.webbudget.server.domain.entities.financial.WalletBalanceSummary
import br.com.webbudget.server.domain.entities.registration.Wallet
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.registration.WalletRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.time.LocalDate

@Service
@Transactional(readOnly = true)
class WalletBalanceService(
    private val walletRepository: WalletRepository,
    private val invoiceRepository: InvoiceRepository
) {

    fun upcomingInvoices(wallets: List<Wallet>, today: LocalDate): Map<Long, UpcomingInvoices> {

        val until = today.plusDays(UPCOMING_DAYS)
        val unpaidByWallet = invoiceRepository.findUnpaidByWallets(wallets.mapNotNull { it.id })

        return wallets.mapNotNull { wallet ->
            val upcoming = unpaidByWallet[wallet.id].orEmpty()
                .map { invoice -> invoice to invoice.dueDate() }
                .filter { (_, dueDate) -> !dueDate.isAfter(until) }
                .sortedBy { (_, dueDate) -> dueDate }
                .map { (invoice, _) -> invoice }

            if (upcoming.isEmpty()) {
                null
            } else {
                val total = upcoming.fold(BigDecimal.ZERO) { sum, invoice -> sum.add(invoice.value) }
                val shortfall = total.subtract(wallet.currentBalance).max(BigDecimal.ZERO)
                wallet.id!! to UpcomingInvoices(total, shortfall, until, upcoming)
            }
        }.toMap()
    }

    fun summarize(today: LocalDate): WalletBalanceSummary {

        val wallets = walletRepository.findAllWithBalances()
            .filter { wallet -> wallet.active || wallet.totalBalance.signum() != 0 }

        val upcomingInvoices = upcomingInvoices(wallets, today)

        return WalletBalanceSummary(
            wallets = wallets,
            upcomingInvoices = upcomingInvoices,
            currentBalance = wallets.sumOf { it.currentBalance },
            compartmentsBalance = wallets.sumOf { it.compartmentsBalance },
            totalBalance = wallets.sumOf { it.totalBalance },
            shortfallCount = upcomingInvoices.values.count { it.shortfall.signum() > 0 }
        )
    }

    private companion object {
        const val UPCOMING_DAYS = 10L
    }
}
