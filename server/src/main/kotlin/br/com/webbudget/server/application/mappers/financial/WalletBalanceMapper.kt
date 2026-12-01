package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.LastReconciliationView
import br.com.webbudget.server.application.payloads.financial.UpcomingInvoiceCardView
import br.com.webbudget.server.application.payloads.financial.UpcomingInvoiceView
import br.com.webbudget.server.application.payloads.financial.UpcomingInvoicesView
import br.com.webbudget.server.application.payloads.financial.WalletBalanceView
import br.com.webbudget.server.application.payloads.financial.WalletBalancesView
import br.com.webbudget.server.domain.entities.financial.UpcomingInvoices
import br.com.webbudget.server.domain.entities.financial.WalletBalanceSummary
import br.com.webbudget.server.domain.entities.registration.Wallet
import org.springframework.stereotype.Component

@Component
class WalletBalanceMapper {

    fun mapToView(wallet: Wallet, upcomingInvoices: UpcomingInvoices? = null): WalletBalanceView = WalletBalanceView(
        id = wallet.externalId!!,
        name = wallet.name,
        type = wallet.type,
        active = wallet.active,
        bank = wallet.bank,
        agency = wallet.agency,
        number = wallet.number,
        currentBalance = wallet.currentBalance,
        compartmentsBalance = wallet.compartmentsBalance,
        totalBalance = wallet.totalBalance,
        compartmentCount = wallet.compartmentCount,
        lastEntryOn = wallet.lastEntryOn,
        lastReconciliation = wallet.lastReconciliation?.let {
            LastReconciliationView(it.externalId, it.createdOn, it.difference)
        },
        upcomingInvoices = upcomingInvoices?.let { mapUpcoming(it) }
    )

    fun mapToView(summary: WalletBalanceSummary): WalletBalancesView = WalletBalancesView(
        wallets = summary.wallets.map { wallet -> mapToView(wallet, summary.upcomingInvoices[wallet.id]) },
        currentBalance = summary.currentBalance,
        compartmentsBalance = summary.compartmentsBalance,
        totalBalance = summary.totalBalance,
        shortfallCount = summary.shortfallCount
    )

    private fun mapUpcoming(upcomingInvoices: UpcomingInvoices): UpcomingInvoicesView = UpcomingInvoicesView(
        total = upcomingInvoices.total,
        shortfall = upcomingInvoices.shortfall,
        until = upcomingInvoices.until,
        items = upcomingInvoices.invoices.map { invoice ->
            UpcomingInvoiceView(
                id = invoice.externalId!!,
                card = UpcomingInvoiceCardView(
                    id = invoice.card.externalId,
                    name = invoice.card.name,
                    lastFourDigits = invoice.card.lastFourDigits
                ),
                dueDate = invoice.dueDate(),
                value = invoice.value,
                status = invoice.status
            )
        }
    )
}
