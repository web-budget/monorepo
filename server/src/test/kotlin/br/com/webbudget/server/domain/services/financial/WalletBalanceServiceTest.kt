package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.registration.Wallet
import br.com.webbudget.server.infrastructure.repository.registration.WalletRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

@Sql(
    "/sql/registration/clear-tables.sql",
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-wallet-balances.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class WalletBalanceServiceTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var walletBalanceService: WalletBalanceService

    @Autowired
    private lateinit var walletRepository: WalletRepository

    @Test
    fun `should warn about the closed invoice that falls due within ten days and is bigger than the free balance`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.externalId }).contains(uuidOf(CLOSED_INVOICE))
        assertThat(upcoming.invoices.first { it.externalId == uuidOf(CLOSED_INVOICE) }.status).isEqualTo(Invoice.Status.CLOSED)
        assertThat(upcoming.until).isEqualTo(TODAY.plusDays(10))
        assertThat(upcoming.total).isEqualByComparingTo("275.00")
        assertThat(upcoming.shortfall).isEqualByComparingTo("175.00")
    }

    @Test
    fun `should leave out the invoice that falls due after ten days`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.externalId }).doesNotContain(uuidOf(FAR_INVOICE))
        assertThat(upcoming.invoices.map { it.dueDate() }).allMatch { !it.isAfter(TODAY.plusDays(10)) }
    }

    @Test
    fun `should take the invoice that falls due exactly in ten days and leave the one in eleven out`() {

        val onTheLastDay = walletBalanceService.upcomingInvoices(listOf(findWallet(MAIN_WALLET)), LocalDate.of(2025, 1, 11))
        val oneDayBefore = walletBalanceService.upcomingInvoices(listOf(findWallet(MAIN_WALLET)), LocalDate.of(2025, 1, 10))

        val withFarInvoice = onTheLastDay.values.single().invoices.map { it.externalId }
        val withoutFarInvoice = oneDayBefore.values.single().invoices.map { it.externalId }

        assertThat(withFarInvoice).contains(uuidOf(FAR_INVOICE))
        assertThat(withoutFarInvoice).doesNotContain(uuidOf(FAR_INVOICE))
    }

    @Test
    fun `should leave out the paid invoice`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.externalId }).doesNotContain(uuidOf(PAID_INVOICE))
    }

    @Test
    fun `should take the invoice that is overdue and not paid`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.externalId }).contains(uuidOf(OVERDUE_INVOICE))
        assertThat(upcoming.invoices.first().externalId).isEqualTo(uuidOf(OVERDUE_INVOICE))
        assertThat(upcoming.invoices.first().dueDate()).isEqualTo(LocalDate.of(2024, 9, 10))
    }

    @Test
    fun `should take the cards of the wallet whether they are active or not`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.card.name }).contains("Balance card inactive")
    }

    @Test
    fun `should leave out the invoices of the cards of another wallet`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        assertThat(upcoming.invoices.map { it.card.name }).doesNotContain("Balance card other wallet", "Balance card covered")
        assertThat(upcomingOf(OTHER_WALLET).invoices.map { it.card.name }).containsExactly("Balance card other wallet")
    }

    @Test
    fun `should prefer the due date of the payment over the computed one`() {

        val upcoming = upcomingOf(MAIN_WALLET)

        val invoice = upcoming.invoices.first { it.externalId == uuidOf(PAYMENT_INVOICE) }

        assertThat(invoice.paymentDueDate()).isEqualTo(LocalDate.of(2025, 1, 25))
        assertThat(invoice.dueDate()).isEqualTo(LocalDate.of(2025, 1, 12))
    }

    @Test
    fun `should order the invoices by the due date`() {

        val dueDates = upcomingOf(MAIN_WALLET).invoices.map { it.dueDate() }

        assertThat(dueDates).isSorted
        assertThat(dueDates).hasSize(4)
    }

    @Test
    fun `should warn with a zero shortfall when the free balance covers the invoices`() {

        val upcoming = upcomingOf(COVERED_WALLET)

        assertThat(upcoming.total).isEqualByComparingTo("30.00")
        assertThat(upcoming.shortfall).isEqualByComparingTo(BigDecimal.ZERO)
    }

    @Test
    fun `should not warn about a wallet without invoices in the period`() {

        val wallets = listOf(findWallet(MAIN_WALLET), findWallet(ZEROED_WALLET))

        val upcomingInvoices = walletBalanceService.upcomingInvoices(wallets, TODAY)

        assertThat(upcomingInvoices).containsOnlyKeys(wallets.first().id)
    }

    @Test
    fun `should count only the wallets with a shortfall and leave out the zeroed inactive wallet`() {

        val summary = walletBalanceService.summarize(TODAY)

        assertThat(summary.wallets.map { it.name }).containsExactly(
            "Financial test inactive wallet",
            "Financial test other wallet",
            "Financial test wallet"
        )
        assertThat(summary.shortfallCount).isEqualTo(2)
        assertThat(summary.currentBalance).isEqualByComparingTo("300.00")
        assertThat(summary.compartmentsBalance).isEqualByComparingTo("1500.00")
        assertThat(summary.totalBalance).isEqualByComparingTo("1800.00")
    }

    private fun upcomingOf(walletId: String) = walletBalanceService
        .upcomingInvoices(listOf(findWallet(walletId)), TODAY)
        .values
        .single()

    private fun findWallet(walletId: String): Wallet = walletRepository.findByExternalId(uuidOf(walletId))!!

    private fun uuidOf(value: String): UUID = UUID.fromString(value)

    companion object {
        private val TODAY = LocalDate.of(2025, 1, 10)
        private const val MAIN_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        private const val COVERED_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a02"
        private const val OTHER_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a05"
        private const val ZEROED_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a06"
        private const val CLOSED_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f01"
        private const val FAR_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f02"
        private const val PAID_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f03"
        private const val OVERDUE_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f04"
        private const val PAYMENT_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f05"
    }
}
