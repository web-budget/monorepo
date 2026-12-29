package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import kotlin.random.Random

class ImportSuggesterDuplicateTest : BaseImportSuggesterTest() {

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
                        ImportNameMemory.normalize(before.name) == ImportNameMemory.normalize(transactions[index].derivedName)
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
}
