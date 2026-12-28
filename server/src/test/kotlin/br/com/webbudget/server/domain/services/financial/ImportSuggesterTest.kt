package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.CardReference
import br.com.webbudget.server.domain.entities.financial.ClassificationReference
import br.com.webbudget.server.domain.entities.financial.CostCenterReference
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSuggestionContext
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.domain.entities.financial.WalletReference
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs
import kotlin.random.Random

class ImportSuggesterTest {

    private val suggester = ImportSuggester()

    private val period = FinancialPeriodReference(
        1, UUID.randomUUID(), "Period", LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30), FinancialPeriodReference.Status.OPEN
    )
    private val card = CardReference(1, UUID.randomUUID(), "Card", "1234", true, 10)
    private val wallet = WalletReference(1, UUID.randomUUID(), "Wallet", true, BigDecimal("100.00"))
    private val otherWallet = WalletReference(2, UUID.randomUUID(), "Other wallet", true, BigDecimal.ZERO)
    private val inactiveWallet = WalletReference(3, UUID.randomUUID(), "Inactive wallet", false, BigDecimal.ZERO)
    private val costCenter = CostCenterReference(1, UUID.randomUUID(), "Home", "Home", true)
    private val expenseClassification = ClassificationReference(1, UUID.randomUUID(), "Market", Movement.Type.EXPENSE, true)
    private val incomeClassification = ClassificationReference(2, UUID.randomUUID(), "Salary", Movement.Type.INCOME, true)

    private val cardImport = Import(period, card, null, "card.ofx")
    private val walletImport = Import(period, null, wallet, "account.ofx")

    @Test
    fun `should ignore the lines imported before by identity or, in the card, by date, value and name`() {

        val context = context(
            importedBefore = listOf(
                ImportedLine("a", BigDecimal("-10.00"), "Shop one", LocalDate.of(2026, 11, 1), "Shop one", LocalDate.of(2026, 10, 5)),
                ImportedLine("other", BigDecimal("-20.00"), "Shop two old", LocalDate.of(2026, 11, 2), "Shop two", null)
            )
        )

        val cardLines = suggester.suggest(
            cardImport,
            listOf(
                transaction("a", "-10.0", "Shop one"),
                transaction("changed", "-20.00", "Shop two", date = LocalDate.of(2026, 11, 2)),
                transaction("changed", "-20.00", "Shop two", date = LocalDate.of(2026, 11, 3))
            ),
            context
        )

        assertThat(cardLines.map { it.alreadyImported }).containsExactly(true, true, false)
        assertThat(cardLines.map { it.ignoreReason }).containsExactly(ImportLine.ALREADY_IMPORTED, ImportLine.ALREADY_IMPORTED, null)
        assertThat(cardLines[0].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 10, 5))
        assertThat(cardLines[1].ignoreReasonOn).isNull()
        assertThat(cardLines.map { it.action }).containsExactly(ImportAction.IGNORE, ImportAction.IGNORE, ImportAction.CREATE)

        val walletLines = suggester.suggest(
            walletImport,
            listOf(
                transaction("changed", "-20.00", "Shop two", date = LocalDate.of(2026, 11, 2)),
                transaction("a", "-10.00", "Shop one")
            ),
            context
        )

        assertThat(walletLines.map { it.alreadyImported }).containsExactly(false, true)
    }

    @Test
    fun `should always ignore a credit in the card and the paired international fees`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "1500.00", "Pagamento recebido", kind = OfxTransactionKind.PAYMENT_RECEIVED),
                transaction("2", "-3.50", "IOF de compra internacional", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE),
                transaction("3", "3.50", "IOF de volta de loja", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE_REFUND),
                transaction("4", "-9.00", "IOF de compra internacional", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE),
                transaction("5", "59.90", "Estorno loja"),
                transaction("6", "-12.00", "IOF de compra internacional", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE),
                transaction("7", "12.00", "IOF de volta de loja", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE_REFUND)
            ),
            context()
        )

        assertThat(lines.map { it.action }).containsExactly(
            ImportAction.IGNORE,
            ImportAction.IGNORE,
            ImportAction.IGNORE,
            ImportAction.CREATE,
            ImportAction.IGNORE,
            ImportAction.IGNORE,
            ImportAction.IGNORE
        )
        assertThat(lines.map { it.position }).containsExactly(1, 2, 3, 4, 5, 6, 7)
        assertThat(lines.map { it.ignoreReason }).containsExactly(
            ImportLine.PAYMENT_RECEIVED, ImportLine.IOF_PAIR, ImportLine.IOF_PAIR, null, ImportLine.CREDIT, ImportLine.IOF_PAIR, ImportLine.IOF_PAIR
        )
        assertThat(lines[1].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 11, 1))
    }

    @Test
    fun `should link an installment to the open movement launched by a recurring of the card with the same value and installment`() {

        val movement = movement(10, "Phone 3/12", "249.90", recurringId = 5, recurringCardId = 1, installment = 3, installments = 12)

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-249.90", "Phone", installment = 3, installments = 12),
                transaction("2", "-249.90", "Phone", installment = 3, installments = 12),
                transaction("3", "-249.00", "Phone", installment = 3, installments = 12)
            ),
            context(movements = listOf(movement))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[0].link).isSameAs(movement)
        assertThat(lines[0].differentValue).isFalse()
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE_RECURRING)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE_RECURRING)
    }

    @Test
    fun `should link a line without installments to a recurring without installments by value and name`() {

        val movement = movement(10, "Streaming", "39.90", recurringId = 5, recurringCardId = 1)
        val otherCardMovement = movement(11, "Streaming", "39.90", recurringId = 6, recurringCardId = 99)

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-39.90", "STREAMING"), transaction("2", "-39.90", "Other name")),
            context(movements = listOf(otherCardMovement, movement))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[0].link).isSameAs(movement)
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should link by the name memory to a recurring movement or to a purchase of the invoice`() {

        val movement = movement(10, "Insurance", "64.90", recurringId = 7, recurringCardId = null)
        val unrelated = movement(11, "Unrelated", "70.00", recurringId = null, recurringCardId = null)
        val purchase = candidate(ImportCandidateKind.PURCHASE, 20, "Restaurant", "214.60")

        val memories = memories(
            memory("Insurance co", ImportAction.LINK, recurringId = 7),
            memory("Restaurant", ImportAction.LINK, recurringId = null),
            memory("Unrelated shop", ImportAction.LINK, recurringId = null)
        )

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-64.90", "Insurance co"),
                transaction("2", "-214.60", "Restaurant"),
                transaction("3", "-70.00", "Unrelated shop"),
                transaction("4", "-1.00", "Insurance co")
            ),
            context(movements = listOf(unrelated, movement), purchases = listOf(purchase), memories = memories)
        )

        assertThat(lines[0].link).isSameAs(movement)
        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[1].link).isSameAs(purchase)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[3].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should launch the recurring that matches the installment and value or create a recurring`() {

        val recurring = candidate(ImportCandidateKind.RECURRING, 30, "Glasses", "180.00", installment = 3, installments = 5)

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-180.00", "Glasses", installment = 3, installments = 5),
                transaction("2", "-95.00", "Shop", installment = 2, installments = 4),
                transaction("3", "-180.00", "Glasses", installment = 3, installments = 6),
                transaction("4", "-50.00", "Plain shop")
            ),
            context(
                recurringMovements = listOf(recurring),
                memories = memories(
                    ImportNameMemory(
                        Import.Target.CARD, ImportNameMemory.normalize("Shop"), ImportAction.CREATE, costCenter, incomeClassification, null, null
                    )
                )
            )
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LAUNCH_RECURRING)
        assertThat(lines[0].link).isSameAs(recurring)
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE_RECURRING)
        assertThat(lines[1].installment).isEqualTo(2)
        assertThat(lines[1].installments).isEqualTo(4)
        assertThat(lines[1].costCenter).isSameAs(costCenter)
        assertThat(lines[1].classification).isNull()
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE_RECURRING)
        assertThat(lines[3].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should fill the cost center and the classification of a created line from the memory`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-10.00", "Market")),
            context(memories = memories(memory("Market", ImportAction.CREATE, recurringId = null)))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[0].costCenter).isSameAs(costCenter)
        assertThat(lines[0].classification).isSameAs(expenseClassification)
        assertThat(lines[0].pendingReasons()).isEmpty()
    }

    @Test
    fun `should suggest the invoice payment of the wallet and preselect the one with the same value`() {

        val small = candidate(ImportCandidateKind.MOVEMENT, 40, "Invoice small", "1169.00", invoicePayment = true)
        val exact = candidate(ImportCandidateKind.MOVEMENT, 41, "Invoice exact", "1873.22", invoicePayment = true)

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "-1873.22", "Pagamento de fatura", kind = OfxTransactionKind.INVOICE_PAYMENT),
                transaction("2", "-1.00", "Pagamento de fatura", kind = OfxTransactionKind.INVOICE_PAYMENT),
                transaction("3", "50.00", "Pagamento de fatura", kind = OfxTransactionKind.INVOICE_PAYMENT)
            ),
            context(invoicePayments = listOf(small, exact))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.INVOICE_PAYMENT)
        assertThat(lines[0].link).isSameAs(exact)
        assertThat(lines[1].action).isEqualTo(ImportAction.INVOICE_PAYMENT)
        assertThat(lines[1].link).isNull()
        assertThat(lines[1].pendingReasons()).containsExactly(ImportLine.LINK)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)

        val withoutPayments = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-1873.22", "Pagamento de fatura", kind = OfxTransactionKind.INVOICE_PAYMENT)),
            context()
        )

        assertThat(withoutPayments[0].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should link an income to an open income and an expense to an open expense of any period by the memory`() {

        val salary = movement(50, "Salary", "8400.00", recurringId = 8, type = Movement.Type.INCOME)
        val rent = movement(51, "Rent", "8400.00", recurringId = 9, type = Movement.Type.EXPENSE)

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "8400.00", "Company"),
                transaction("2", "-8400.00", "Landlord"),
                transaction("3", "-8400.00", "Company")
            ),
            context(
                movements = listOf(rent, salary),
                memories = memories(
                    memory("Company", ImportAction.LINK, recurringId = 8),
                    memory("Landlord", ImportAction.LINK, recurringId = 9)
                )
            )
        )

        assertThat(lines[0].link).isSameAs(salary)
        assertThat(lines[1].link).isSameAs(rent)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should never link a credit to the open reimbursement, even with the same value`() {

        val reimbursement = movement(60, "Reimbursement", "120.00", recurringId = null, type = Movement.Type.INCOME, reimbursement = true)

        val lines = suggester.suggest(
            walletImport,
            listOf(transaction("1", "120.00", "Friend")),
            context(movements = listOf(reimbursement))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[0].link).isNull()
    }

    @Test
    fun `should link an outgoing registered transfer and ignore an incoming one, both marked as registered`() {

        val outgoing = transfer(60, "200.00", from = 1, to = 2, date = LocalDate.of(2026, 11, 20))
        val incoming = transfer(61, "300.00", from = 2, to = 1, date = LocalDate.of(2026, 11, 19))
        val farAway = transfer(62, "75.00", from = 1, to = 2, date = LocalDate.of(2026, 10, 1))
        val otherWalletTransfer = transfer(63, "10.00", from = 2, to = 3, date = LocalDate.of(2026, 11, 20))

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "-200.00", "Maria", date = LocalDate.of(2026, 11, 22)),
                transaction("2", "300.00", "Maria", date = LocalDate.of(2026, 11, 19)),
                transaction("3", "-75.00", "Maria", date = LocalDate.of(2026, 11, 20)),
                transaction("4", "-200.00", "Maria", date = LocalDate.of(2026, 11, 20)),
                transaction("5", "-10.00", "Maria", date = LocalDate.of(2026, 11, 20))
            ),
            context(transfers = listOf(outgoing, incoming, farAway, otherWalletTransfer))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[0].link).isSameAs(outgoing)
        assertThat(lines[0].alreadyRegistered).isTrue()
        assertThat(lines[1].action).isEqualTo(ImportAction.IGNORE)
        assertThat(lines[1].alreadyRegistered).isTrue()
        assertThat(lines[1].ignoreReason).isEqualTo(ImportLine.ALREADY_REGISTERED)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[3].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[3].alreadyRegistered).isFalse()
        assertThat(lines[4].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should suggest a transfer or ignore from the memory only when it fits the line`() {

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "-1000.00", "Fund"),
                transaction("2", "1000.00", "Fund"),
                transaction("3", "-1.00", "Closed fund"),
                transaction("4", "-1.00", "Same wallet fund"),
                transaction("5", "-1.00", "No wallet fund"),
                transaction("6", "-5.00", "Noise"),
                transaction("7", "-5.00", "Market")
            ),
            context(
                memories = memories(
                    memory("Fund", ImportAction.TRANSFER, wallet = otherWallet),
                    memory("Closed fund", ImportAction.TRANSFER, wallet = inactiveWallet),
                    memory("Same wallet fund", ImportAction.TRANSFER, wallet = wallet),
                    memory("No wallet fund", ImportAction.TRANSFER),
                    memory("Noise", ImportAction.IGNORE),
                    memory("Market", ImportAction.CREATE, recurringId = null)
                )
            )
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.TRANSFER)
        assertThat(lines[0].targetWallet).isSameAs(otherWallet)
        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[3].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[4].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[5].action).isEqualTo(ImportAction.IGNORE)
        assertThat(lines[5].fromMemory).isTrue()
        assertThat(lines[6].classification).isSameAs(expenseClassification)
    }

    @Test
    fun `should not link a candidate with another value`() {

        val movement = movement(10, "Phone 3/12", "250.00", recurringId = 5, recurringCardId = 1, installment = 3, installments = 12)

        val lines = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-249.90", "Phone")),
            context(
                movements = listOf(movement),
                memories = memories(memory("Phone", ImportAction.LINK, recurringId = 5))
            )
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[0].differentValue).isFalse()

        val cardLines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-250.00", "Phone", installment = 3, installments = 12)),
            context(movements = listOf(movement))
        )

        assertThat(cardLines[0].differentValue).isFalse()

        val purchase = candidate(ImportCandidateKind.PURCHASE, 20, "Restaurant", "200.00")

        val differing = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-214.60", "Restaurant")),
            context(
                purchases = listOf(purchase),
                memories = memories(memory("Restaurant", ImportAction.LINK, recurringId = null))
            )
        )

        assertThat(differing[0].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should launch a recurring without installments by value and name when the line has no installment`() {

        val recurring = candidate(ImportCandidateKind.RECURRING, 31, "Phone plan", "45.00")
        val otherValue = candidate(ImportCandidateKind.RECURRING, 32, "Gym", "80.00")
        val parceled = candidate(ImportCandidateKind.RECURRING, 33, "Sofa", "300.00", installment = 2, installments = 6)

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-45.00", "PHONE PLAN"),
                transaction("2", "-79.00", "Gym"),
                transaction("3", "-45.00", "Other name"),
                transaction("4", "-300.00", "Sofa"),
                transaction("5", "-45.00", "Phone plan", installment = 2, installments = 6)
            ),
            context(recurringMovements = listOf(recurring, otherValue, parceled))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LAUNCH_RECURRING)
        assertThat(lines[0].link).isSameAs(recurring)
        assertThat(lines[1].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[3].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[4].action).isEqualTo(ImportAction.CREATE_RECURRING)
    }

    @Test
    fun `should report the pending reasons of every action`() {

        val line = suggester.suggest(cardImport, listOf(transaction("1", "-10.00", "Shop")), context())[0]

        assertThat(line.pendingReasons()).containsExactly(ImportLine.COST_CENTER, ImportLine.CLASSIFICATION)

        line.action = ImportAction.CREATE_RECURRING

        assertThat(line.pendingReasons()).containsExactly(ImportLine.COST_CENTER, ImportLine.CLASSIFICATION)

        line.action = ImportAction.LAUNCH_RECURRING

        assertThat(line.pendingReasons()).containsExactly(ImportLine.LINK)

        line.action = ImportAction.TRANSFER

        assertThat(line.pendingReasons()).containsExactly(ImportLine.WALLET)

        line.action = ImportAction.IGNORE

        assertThat(line.pendingReasons()).isEmpty()

        line.link = candidate(ImportCandidateKind.MOVEMENT, 1, "Linked", "20.00")
        line.action = ImportAction.LINK
        line.refreshDifferentValue()

        assertThat(line.differentValue).isTrue()

        line.clearAction()

        assertThat(line.link).isNull()
        assertThat(line.differentValue).isFalse()
    }

    @Test
    fun `should drop the words with a digit from the key`() {

        assertThat(ImportNameMemory.normalize("IFOOD *8F3K2")).isEqualTo("ifood")
        assertThat(ImportNameMemory.normalize("LOJA 0231 CENTRO")).isEqualTo("loja centro")
        assertThat(ImportNameMemory.normalize("12345")).isEqualTo("12345")
        assertThat(ImportNameMemory.normalize("Pedido 77 99")).isEqualTo("pedido")
        assertThat(ImportNameMemory.normalize("*** 4a")).isEqualTo("4a")
    }

    @Test
    fun `should pair a refund with the purchase of the same value in the card, preferring the same name and the closest date`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-59.90", "Shop north", date = LocalDate.of(2026, 11, 2)),
                transaction("2", "-59.90", "Shop south", date = LocalDate.of(2026, 11, 3)),
                transaction("3", "-59.90", "Shop south", date = LocalDate.of(2026, 11, 25)),
                transaction("4", "59.90", "Shop south", date = LocalDate.of(2026, 11, 10)),
                transaction("5", "59.90", "Shop west", date = LocalDate.of(2026, 11, 11)),
                transaction("6", "20.00", "Shop alone", date = LocalDate.of(2026, 11, 12))
            ),
            context()
        )

        assertThat(lines.map { it.ignoreReason }).containsExactly(
            ImportLine.REFUND_PAIR, ImportLine.REFUND_PAIR, null, ImportLine.REFUND_PAIR, ImportLine.REFUND_PAIR, ImportLine.CREDIT
        )
        assertThat(lines.map { it.action }).containsExactly(
            ImportAction.IGNORE,
            ImportAction.IGNORE,
            ImportAction.CREATE,
            ImportAction.IGNORE,
            ImportAction.IGNORE,
            ImportAction.IGNORE
        )
        assertThat(lines[1].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 11, 10))
        assertThat(lines[3].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 11, 3))
        assertThat(lines[4].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 11, 2))
        assertThat(lines[0].ignoreReasonOn).isEqualTo(LocalDate.of(2026, 11, 11))
        assertThat(lines[2].ignoreReasonOn).isNull()
    }

    @Test
    fun `should pair each line only once and never pair the received payment or the fees already paired`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-100.00", "Shop"),
                transaction("2", "100.00", "Pagamento recebido", kind = OfxTransactionKind.PAYMENT_RECEIVED),
                transaction("3", "-5.00", "IOF de compra internacional", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE),
                transaction("4", "5.00", "IOF de volta de loja", kind = OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE_REFUND),
                transaction("5", "-5.00", "Snack"),
                transaction("6", "-30.00", "Cinema"),
                transaction("7", "30.00", "Estorno cinema 1"),
                transaction("8", "30.00", "Estorno cinema 2")
            ),
            context()
        )

        assertThat(lines.map { it.ignoreReason }).containsExactly(
            null,
            ImportLine.PAYMENT_RECEIVED,
            ImportLine.IOF_PAIR,
            ImportLine.IOF_PAIR,
            null,
            ImportLine.REFUND_PAIR,
            ImportLine.REFUND_PAIR,
            ImportLine.CREDIT
        )
        assertThat(lines[0].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[4].action).isEqualTo(ImportAction.CREATE)
    }

    @Test
    fun `should not pair a refund in an account statement`() {

        val lines = suggester.suggest(
            walletImport,
            listOf(
                transaction("1", "-40.00", "Shop"),
                transaction("2", "40.00", "Refund shop")
            ),
            context()
        )

        assertThat(lines.map { it.ignoreReason }).containsOnlyNulls()
        assertThat(lines.map { it.action }).containsExactly(ImportAction.CREATE, ImportAction.CREATE)
    }

    @Test
    fun `should find the memory by the key without the digit words and apply the display name`() {

        val remembered = memory("Ifood", ImportAction.CREATE, displayName = "Delivery")

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-30.00", "IFOOD *8F3K2"), transaction("2", "-30.00", "Other shop")),
            context(memories = memories(remembered))
        )

        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[0].name).isEqualTo("Delivery")
        assertThat(lines[0].description).isEqualTo("IFOOD *8F3K2")
        assertThat(lines[0].costCenter).isSameAs(costCenter)
        assertThat(lines[1].fromMemory).isFalse()
        assertThat(lines[1].name).isEqualTo("Other shop")
    }

    @Test
    fun `should keep the name of the file when the memory has no display name`() {

        val lines = suggester.suggest(
            cardImport,
            listOf(transaction("1", "-30.00", "Ifood")),
            context(memories = memories(memory("Ifood", ImportAction.CREATE)))
        )

        assertThat(lines[0].fromMemory).isTrue()
        assertThat(lines[0].name).isEqualTo("Ifood")
    }

    @Test
    fun `should apply the display name when the memory links the line and match the candidates by the key or by the display name`() {

        val remembered = memory("Gym", ImportAction.LINK, displayName = "Fitness club")

        val byKey = candidate(ImportCandidateKind.PURCHASE, 1, "Gym 5", "80.00")
        val byDisplayName = candidate(ImportCandidateKind.PURCHASE, 2, "Fitness club", "90.00")
        val byOtherName = candidate(ImportCandidateKind.PURCHASE, 3, "Fitness", "70.00")

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-80.00", "GYM 77"),
                transaction("2", "-90.00", "GYM 78"),
                transaction("3", "-70.00", "GYM 79")
            ),
            context(memories = memories(remembered), purchases = listOf(byKey, byDisplayName, byOtherName))
        )

        assertThat(lines[0].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[0].link).isSameAs(byKey)
        assertThat(lines[0].name).isEqualTo("Fitness club")
        assertThat(lines[1].link).isSameAs(byDisplayName)
        assertThat(lines[1].name).isEqualTo("Fitness club")
        assertThat(lines[2].action).isEqualTo(ImportAction.CREATE)
        assertThat(lines[2].link).isNull()
    }

    @Test
    fun `should ignore a line imported before by the key of the name of the file, with or without the digit words`() {

        val context = context(
            importedBefore = listOf(
                ImportedLine("old", BigDecimal("-10.00"), "Shop 4", LocalDate.of(2026, 11, 1), "Shop 4", LocalDate.of(2026, 10, 5))
            )
        )

        val lines = suggester.suggest(cardImport, listOf(transaction("new", "-10.00", "SHOP 9")), context)

        assertThat(lines[0].alreadyImported).isTrue()
    }

    @Test
    fun `should choose the line imported before exactly as the linear scan of the history does`() {

        val dates = (1..3).map { LocalDate.of(2026, 11, it) }
        val values = listOf("-10.00", "-10", "-20.50", "-20.5", "0", "0.00", "-0.0", "15.250", "15.25")
        val names = listOf("Shop 1", "Shop", "Market 22", "Cafe")

        val handmade = listOf(
            ImportedLine("late-card", BigDecimal("-30.0"), "Late", dates[0], "Card only 7", LocalDate.of(2026, 9, 1)),
            ImportedLine("both", BigDecimal("-30"), "Both", dates[1], "Other", LocalDate.of(2026, 9, 2)),
            ImportedLine("other", BigDecimal("-30.00"), "Both again", dates[1], "Both name", LocalDate.of(2026, 9, 3))
        )

        val history = (0 until 120).map { index ->
            ImportedLine(
                fitId = "fit-${index % 7}",
                value = BigDecimal(values[index % values.size]),
                description = "Description ${index % 5}",
                postedOn = dates[index % dates.size],
                name = names[(index / 3) % names.size],
                importedOn = LocalDate.of(2026, 10, 1).plusDays(index.toLong())
            )
        } + handmade

        val transactions = (0 until 160).map { index ->
            transaction(
                fitId = "fit-${index % 9}",
                amount = values[(index / 2) % values.size],
                memo = if (index % 4 == 0) "Description ${index % 5}" else "${names[index % names.size]} ${index % 3}",
                date = dates[index % dates.size]
            )
        } + listOf(
            transaction("both", "-30.000", "Both name 5", date = dates[1]),
            transaction("none", "-30.00", "BOTH NAME", date = dates[1]),
            transaction("late-card", "-30", "CARD ONLY 9", date = dates[0]),
            transaction("zero", "0.000", "Cafe", date = dates[2])
        )

        listOf(cardImport, walletImport).forEach { import ->

            val lines = suggester.suggest(import, transactions, context(importedBefore = history))

            val expected = lines.mapIndexed { index, line ->
                history.firstOrNull { before ->
                    val sameIdentity = before.fitId == line.fitId &&
                        before.value.compareTo(line.value) == 0 &&
                        before.description == line.description
                    val sameCardLine = import.isCard &&
                        before.postedOn == line.postedOn &&
                        before.value.compareTo(line.value) == 0 &&
                        ImportNameMemory.normalize(before.name) == ImportNameMemory.normalize(transactions[index].name)
                    sameIdentity || sameCardLine
                }
            }

            assertThat(expected.count { it != null }).isGreaterThan(3)
            assertThat(expected.count { it != null }).isLessThan(expected.size)
            assertThat(lines.map { it.alreadyImported }).isEqualTo(expected.map { it != null })
            assertThat(lines.map { it.ignoreReasonOn }).isEqualTo(expected.map { it?.importedOn })
        }
    }

    @Test
    fun `should normalize each distinct name once per processing, however large the history and the candidates are`() {

        val calls = mutableListOf<String>()
        val countingSuggester = ImportSuggester { name -> calls.add(name); ImportNameMemory.normalize(name) }

        val history = (1..600).map { index ->
            ImportedLine("fit-$index", BigDecimal("-10.00"), "Description $index", LocalDate.of(2026, 11, 1), "Old shop ${index % 20}", null)
        }
        val purchases = (1..300).map { index -> candidate(ImportCandidateKind.PURCHASE, index.toLong(), "Purchase ${index % 10}", "10.00") }
        val remembered = memory("File shop 0", ImportAction.LINK, displayName = "Display shop")

        val transactions = (0 until 200).map { index ->
            transaction("new-$index", "-10.00", "File shop ${index % 5}")
        }

        countingSuggester.suggest(cardImport, transactions, context(importedBefore = history, memories = memories(remembered), purchases = purchases))

        val distinctNames = 20 + 10 + 5 + 1

        assertThat(calls.size).isLessThanOrEqualTo(distinctNames)
        assertThat(calls).doesNotHaveDuplicates()
    }

    @Test
    fun `should normalize the names of the memory`() {

        assertThat(ImportNameMemory.normalize("  São João & Café - LTDA ")).isEqualTo("sao joao cafe ltda")
        assertThat(ImportNameMemory.normalize("A".repeat(200))).hasSize(150)
    }

    @Test
    fun `should normalize each name once and pair every refund when pairing a large statement`() {

        fun normalizations(size: Int): Int {


            val transactions = (0 until size).map { index ->
                transaction("f$index", if (index % 2 == 0) "1.00" else "-1.00", "Shop name")
            }

            var calls = 0

            val pairs = mutableMapOf<Int, ImportLinePairing.LinePairing>()

            ImportLinePairing.pairRefunds(transactions, pairs) {
                calls++
                ImportNameMemory.normalize(it.name)
            }

            assertThat(pairs).hasSize(size)

            return calls
        }

        assertThat(normalizations(500)).isEqualTo(500)
        assertThat(normalizations(1000)).isEqualTo(1000)
        assertThat(normalizations(4000)).isEqualTo(4000)
    }

    @Test
    fun `should pair refunds the same way a full scan would`() {

        val random = Random(722)
        val names = listOf("Shop north", "Shop south", "Shop 12", "Cafe", "Cafe 3")
        val amounts = listOf("10.00", "10.0", "25.50", "7.00")

        repeat(50) {

            val transactions = (0 until 60).map { index ->
                val amount = BigDecimal(amounts[random.nextInt(amounts.size)]).let { if (random.nextBoolean()) it else it.negate() }
                transaction(
                    "f$index",
                    amount.toPlainString(),
                    names[random.nextInt(names.size)],
                    kind = if (random.nextInt(10) == 0) OfxTransactionKind.PAYMENT_RECEIVED else OfxTransactionKind.REGULAR,
                    date = LocalDate.of(2026, 11, 1).plusDays(random.nextLong(10))
                )
            }

            val taken = transactions.indices.filter { random.nextInt(6) == 0 }.toSet()
            val pairs = taken.associateWith { ImportLinePairing.LinePairing(ImportLine.IOF_PAIR, it) }.toMutableMap()

            ImportLinePairing.pairRefunds(transactions, pairs)

            val expected = fullScanPairing(transactions, taken)

            assertThat(pairs.mapValues { it.value.otherIndex }).isEqualTo(expected)
        }
    }

    private fun fullScanPairing(transactions: List<OfxTransaction>, taken: Set<Int>): Map<Int, Int> {

        val pairs = taken.associateWith { it }.toMutableMap()

        transactions.withIndex()
            .filter { it.value.amount.signum() > 0 && it.value.kind != OfxTransactionKind.PAYMENT_RECEIVED && it.index !in taken }
            .forEach { refund ->

                val purchase = transactions.withIndex()
                    .filter {
                        it.value.amount.signum() < 0 && it.index !in pairs && it.value.amount.abs().compareTo(refund.value.amount) == 0
                    }
                    .minWithOrNull(
                        compareBy<IndexedValue<OfxTransaction>> {
                            if (ImportNameMemory.normalize(it.value.name) == ImportNameMemory.normalize(refund.value.name)) 0 else 1
                        }.thenBy { abs(ChronoUnit.DAYS.between(it.value.postedOn, refund.value.postedOn)) }
                    )

                if (purchase != null) {
                    pairs[refund.index] = purchase.index
                    pairs[purchase.index] = refund.index
                }
            }

        return pairs
    }

    @Test
    fun `should link the estimated movement of the card with a different value, asking the name of an installment`() {

        val energy = movement(10, "Power plant", "100.00", recurringId = 5, recurringCardId = 1, estimated = true)
        val phone = movement(11, "Phone 3/10", "90.00", recurringId = 6, recurringCardId = 1, installment = 3, installments = 10, estimated = true)
        val otherCard = movement(12, "Water", "50.00", recurringId = 7, recurringCardId = 99, estimated = true)
        val informed = movement(13, "Gas", "70.00", recurringId = 8, recurringCardId = 1)

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-99.00", "Tv shop", installment = 3, installments = 10),
                transaction("2", "-99.00", "Phone", installment = 4, installments = 10),
                transaction("3", "-99.00", "Phone", installment = 3, installments = 10),
                transaction("4", "-120.00", "Power plant"),
                transaction("5", "-60.00", "Water"),
                transaction("6", "-75.00", "Gas")
            ),
            context(movements = listOf(energy, phone, otherCard, informed))
        )

        assertThat(lines.map { it.link }).containsExactly(null, null, phone, energy, null, null)
        assertThat(lines.map { it.differentValue }).containsExactly(false, false, true, true, false, false)
        assertThat(lines[3].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[3].fromMemory).isFalse()
    }

    @Test
    fun `should link the estimated movement by the name memory with a different value`() {

        val estimate = movement(10, "Water company", "100.00", recurringId = 7, estimated = true)
        val income = movement(11, "Water refund", "100.00", recurringId = 8, estimated = true, type = Movement.Type.INCOME)
        val informed = movement(12, "Internet", "100.00", recurringId = 9)

        val memories = memories(
            memory("Water co", ImportAction.LINK, recurringId = 7, displayName = "Water bill"),
            memory("Refund co", ImportAction.LINK, recurringId = 8),
            memory("Net co", ImportAction.LINK, recurringId = 9),
            memory("No recurring", ImportAction.LINK, recurringId = null)
        )

        val transactions = listOf(
            transaction("1", "-120.00", "No recurring"),
            transaction("2", "-120.00", "Water co"),
            transaction("3", "-120.00", "Refund co"),
            transaction("4", "130.00", "Refund co"),
            transaction("5", "-120.00", "Net co")
        )

        val lines = suggester.suggest(walletImport, transactions, context(movements = listOf(estimate, income, informed), memories = memories))

        assertThat(lines.map { it.link }).containsExactly(null, estimate, null, income, null)
        assertThat(lines[1].name).isEqualTo("Water bill")
        assertThat(lines[1].fromMemory).isTrue()
        assertThat(lines[1].differentValue).isTrue()

        val card = suggester.suggest(
            cardImport,
            listOf(transaction("2", "-120.00", "Water co", date = LocalDate.of(2026, 9, 1))),
            context(movements = listOf(estimate), memories = memories)
        )

        assertThat(card.single().link).isSameAs(estimate)
        assertThat(card.single().fromMemory).isTrue()
    }

    @Test
    fun `should prefer the movement of the same value over the estimated one`() {

        val estimate = movement(10, "Water company", "100.00", recurringId = 7, estimated = true)
        val exact = movement(11, "Water company", "120.00", recurringId = 7)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        val line = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-120.00", "Water co")),
            context(movements = listOf(estimate, exact), memories = memories)
        ).single()

        assertThat(line.link).isSameAs(exact)
        assertThat(line.differentValue).isFalse()
    }

    @Test
    fun `should pick the estimate of the period of the line date or of the closest one before, never a later one`() {

        val september = estimate(10, 9)
        val october = estimate(11, 10)
        val november = estimate(12, 11)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        fun links(movements: List<ImportCandidate>, vararg months: Int) = suggester.suggest(
            walletImport,
            months.mapIndexed { index, month -> transaction("$index", "-120.00", "Water co", date = LocalDate.of(2026, month, 15)) },
            context(movements = movements, memories = memories)
        ).map { it.link }

        val both = listOf(october, november)

        assertThat(links(both, 10, 11)).containsExactly(october, november)
        assertThat(links(both, 11, 10)).containsExactly(november, october)
        assertThat(links(listOf(november), 10)).containsExactly(null)
        assertThat(links(listOf(september, october), 11)).containsExactly(october)
        assertThat(links(listOf(september), 11)).containsExactly(september)
    }

    @Test
    fun `should link an estimate of the same value only in the period of the line`() {

        val october = estimate(11, 10)
        val november = estimate(12, 11)
        val cheaperNovember = estimate(13, 11, "90.00")
        val informed = movement(14, "Water company", "90.00", recurringId = 7)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        fun links(movements: List<ImportCandidate>, vararg lines: Pair<Int, String>) = suggester.suggest(
            walletImport,
            lines.mapIndexed { index, (month, amount) -> transaction("$index", amount, "Water co", date = LocalDate.of(2026, month, 15)) },
            context(movements = movements, memories = memories)
        ).map { it.link }

        assertThat(links(listOf(october, november), 11 to "-100.00", 10 to "-120.00")).containsExactly(november, october)
        assertThat(links(listOf(november), 10 to "-100.00")).containsExactly(null)
        assertThat(links(listOf(october, cheaperNovember), 11 to "-100.00")).containsExactly(cheaperNovember)
        assertThat(links(listOf(cheaperNovember, november), 11 to "-100.00")).containsExactly(november)
        assertThat(links(listOf(october, informed), 10 to "-90.00")).containsExactly(informed)
    }

    @Test
    fun `should link the estimate by the name memory in the card only with the same installment`() {

        val third = movement(10, "Course 3/10", "100.00", recurringId = 7, installment = 3, installments = 10, estimated = true)
        val memories = memories(memory("Course", ImportAction.LINK, recurringId = 7))

        val card = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-120.00", "Course", installment = 4, installments = 10),
                transaction("2", "-120.00", "Course", installment = 3, installments = 12),
                transaction("3", "-120.00", "Course"),
                transaction("4", "-120.00", "Course", installment = 3, installments = 10)
            ),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(card.map { it.link }).containsExactly(null, null, null, third)

        val account = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-120.00", "Course")),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(account.single().link).isSameAs(third)
    }

    @Test
    fun `should link an estimate of the same value in the card only with the same installment`() {

        val third = movement(10, "Course 3/10", "100.00", recurringId = 7, installment = 3, installments = 10, estimated = true)
        val memories = memories(memory("Course", ImportAction.LINK, recurringId = 7))

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-100.00", "Course", installment = 4, installments = 10),
                transaction("2", "-100.00", "Course", installment = 3, installments = 10)
            ),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(lines.map { it.link }).containsExactly(null, third)
    }

    private fun estimate(id: Long, month: Int, value: String = "100.00") = movement(
        id,
        "Water company",
        value,
        recurringId = 7,
        estimated = true,
        financialPeriod = FinancialPeriodReference(
            month.toLong(),
            UUID.randomUUID(),
            "Period $month",
            LocalDate.of(2026, month, 1),
            LocalDate.of(2026, month, 1).plusMonths(1).minusDays(1),
            FinancialPeriodReference.Status.OPEN
        )
    )

    private fun context(
        importedBefore: List<ImportedLine> = emptyList(),
        memories: Map<String, ImportNameMemory> = emptyMap(),
        movements: List<ImportCandidate> = emptyList(),
        purchases: List<ImportCandidate> = emptyList(),
        invoicePayments: List<ImportCandidate> = emptyList(),
        transfers: List<ImportCandidate> = emptyList(),
        recurringMovements: List<ImportCandidate> = emptyList()
    ) = ImportSuggestionContext(importedBefore, memories, movements, purchases, invoicePayments, transfers, recurringMovements)

    private fun memories(vararg memories: ImportNameMemory): Map<String, ImportNameMemory> =
        memories.associateBy { it.normalizedName }

    private fun memory(
        name: String,
        action: ImportAction,
        recurringId: Long? = null,
        wallet: WalletReference? = null,
        displayName: String? = null
    ) = ImportNameMemory(
        target = Import.Target.CARD,
        normalizedName = ImportNameMemory.normalize(name),
        action = action,
        costCenter = costCenter,
        classification = expenseClassification,
        wallet = wallet,
        recurringId = recurringId,
        displayName = displayName
    )

    private fun transaction(
        fitId: String,
        amount: String,
        memo: String,
        installment: Int? = null,
        installments: Int? = null,
        kind: OfxTransactionKind = OfxTransactionKind.REGULAR,
        date: LocalDate = LocalDate.of(2026, 11, 1)
    ) = OfxTransaction(
        type = null,
        postedOn = date,
        amount = BigDecimal(amount),
        fitId = fitId,
        memo = memo,
        name = memo,
        installment = installment,
        installments = installments,
        kind = kind
    )

    private fun candidate(
        kind: ImportCandidateKind,
        id: Long,
        name: String,
        value: String,
        installment: Int? = null,
        installments: Int? = null,
        invoicePayment: Boolean = false
    ) = ImportCandidate(
        kind = kind,
        id = id,
        externalId = UUID.randomUUID(),
        name = name,
        value = BigDecimal(value),
        installment = installment,
        installments = installments,
        invoicePayment = invoicePayment
    )

    private fun movement(
        id: Long,
        name: String,
        value: String,
        recurringId: Long?,
        recurringCardId: Long? = null,
        installment: Int? = null,
        installments: Int? = null,
        type: Movement.Type = Movement.Type.EXPENSE,
        reimbursement: Boolean = false,
        estimated: Boolean = false,
        financialPeriod: FinancialPeriodReference? = period
    ) = ImportCandidate(
        kind = ImportCandidateKind.MOVEMENT,
        id = id,
        externalId = UUID.randomUUID(),
        name = name,
        value = BigDecimal(value),
        movementType = type,
        reimbursement = reimbursement,
        recurringId = recurringId,
        recurringCardId = recurringCardId,
        installment = installment,
        installments = installments,
        estimated = estimated,
        financialPeriod = financialPeriod
    )

    private fun transfer(id: Long, value: String, from: Long, to: Long, date: LocalDate) = ImportCandidate(
        kind = ImportCandidateKind.TRANSFER,
        id = id,
        externalId = UUID.randomUUID(),
        name = "Transfer",
        value = BigDecimal(value),
        date = date,
        fromWalletId = from,
        toWalletId = to
    )
}
