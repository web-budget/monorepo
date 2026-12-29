package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.OfxStatementType
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.INVALID_OFX_FILE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.UNSUPPORTED_OFX_TYPE
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class OfxReaderTest {

    private val reader = OfxReader()

    @Test
    fun `should read a credit card statement`() {

        val statement = reader.read(resource("card-statement.ofx"))

        assertThat(statement.type).isEqualTo(OfxStatementType.CREDIT_CARD)
        assertThat(statement.startedOn).isEqualTo(LocalDate.of(2026, 11, 1))
        assertThat(statement.endedOn).isEqualTo(LocalDate.of(2026, 11, 30))
        assertThat(statement.ledgerBalance?.amount).isEqualByComparingTo("-1365.40")
        assertThat(statement.ledgerBalance?.asOf).isEqualTo(LocalDate.of(2026, 11, 30))
        assertThat(statement.transactions).hasSize(7)
    }

    @Test
    fun `should keep the sign, the cents and only the date of each line`() {

        val transactions = reader.read(resource("card-statement.ofx")).transactions

        assertThat(transactions[0].postedOn).isEqualTo(LocalDate.of(2026, 10, 31))
        assertThat(transactions[0].amount).isEqualTo(BigDecimal("-39.90"))
        assertThat(transactions[5].amount).isEqualTo(BigDecimal("1500.00"))
        assertThat(transactions[6].amount).isEqualByComparingTo("-1200.00")
    }

    @Test
    fun `should decode utf-8 files with accents and entities`() {

        val transaction = reader.read(resource("card-statement.ofx")).transactions[1]

        assertThat(transaction.memo).isEqualTo("Padaria São João & Café")
        assertThat(transaction.name).isEqualTo("Padaria São João & Café")
    }

    @Test
    fun `should decode windows-1252 files with accents`() {

        val transaction = reader.read(resource("account-statement.ofx")).transactions[1]

        assertThat(transaction.memo).startsWith("Transferência recebida pelo Pix - EMPRESA FICTÍCIA LTDA")
        assertThat(transaction.memo).contains("Agência")
    }

    @Test
    fun `should split the installment from the name`() {

        val transactions = reader.read(resource("card-statement.ofx")).transactions

        assertThat(transactions[0].name).isEqualTo("Streaming Exemplo")
        assertThat(transactions[0].installment).isEqualTo(1)
        assertThat(transactions[0].installments).isEqualTo(3)
        assertThat(transactions[6].name).isEqualTo("Celular Novo Exemplo")
        assertThat(transactions[6].installment).isEqualTo(10)
        assertThat(transactions[6].installments).isEqualTo(12)
        assertThat(transactions[1].installment).isNull()
        assertThat(transactions[1].installments).isNull()
    }

    @Test
    fun `should identify the special lines of the card`() {

        val transactions = reader.read(resource("card-statement.ofx")).transactions

        assertThat(transactions.map { it.kind }).containsExactly(
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE,
            OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE_REFUND,
            OfxTransactionKind.PAYMENT_RECEIVED,
            OfxTransactionKind.REGULAR
        )
    }

    @Test
    fun `should tell apart lines that repeat the fit id by the value and description`() {

        val transactions = reader.read(resource("card-statement.ofx")).transactions

        assertThat(transactions[2].fitId).isEqualTo(transactions[3].fitId)
        assertThat(transactions.map { Triple(it.fitId, it.amount, it.memo) }.toSet()).hasSize(transactions.size)
    }

    @Test
    fun `should read a bank account statement`() {

        val statement = reader.read(resource("account-statement.ofx"))

        assertThat(statement.type).isEqualTo(OfxStatementType.BANK_ACCOUNT)
        assertThat(statement.ledgerBalance?.amount).isEqualByComparingTo("1250.01")
        assertThat(statement.transactions).hasSize(7)
        assertThat(statement.transactions[0].amount).isEqualByComparingTo("-50.25")
        assertThat(statement.transactions[1].amount).isEqualByComparingTo("3000.00")
    }

    @Test
    fun `should derive the name from each account pattern`() {

        val names = reader.read(resource("account-statement.ofx")).transactions.map { it.name }

        assertThat(names).containsExactly(
            "MARIA FICTÍCIA DA SILVA",
            "EMPRESA FICTÍCIA LTDA",
            "JOÃO EXEMPLO",
            "ENERGIA FICTÍCIA S.A.",
            "ANA EXEMPLO",
            "Pagamento de fatura",
            "Compra no débito - Mercado Exemplo"
        )
    }

    @Test
    fun `should identify the invoice payment of the account`() {

        val transactions = reader.read(resource("account-statement.ofx")).transactions

        assertThat(transactions.map { it.kind }).containsExactly(
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.REGULAR,
            OfxTransactionKind.INVOICE_PAYMENT,
            OfxTransactionKind.REGULAR
        )
    }

    @Test
    fun `should keep the derived name within the limit of the movements`() {

        val longName = "A".repeat(200)
        val content = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>$longName</STMTTRN>")

        assertThat(reader.read(content.toByteArray()).transactions.single().name).hasSize(OfxReader.NAME_MAX_LENGTH)
    }

    @Test
    fun `should cut the memo at the limit of the description and keep the installment that was cut off`() {

        val memo = "B".repeat(600)
        val content = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>$memo - Parcela 2/3</STMTTRN>")

        val transaction = reader.read(content.toByteArray()).transactions.single()

        assertThat(transaction.memo).isEqualTo("B".repeat(OfxReader.MEMO_MAX_LENGTH))
        assertThat(transaction.name).isEqualTo("B".repeat(OfxReader.NAME_MAX_LENGTH))
        assertThat(transaction.installment).isEqualTo(2)
        assertThat(transaction.installments).isEqualTo(3)
    }

    @Test
    fun `should not split a character in two when cutting the memo`() {

        val memo = "B".repeat(OfxReader.MEMO_MAX_LENGTH - 1) + "\uD83D\uDE00"
        val content = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>$memo</STMTTRN>")

        assertThat(reader.read(content.toByteArray()).transactions.single().memo).isEqualTo("B".repeat(OfxReader.MEMO_MAX_LENGTH - 1))
    }

    @Test
    fun `should accept a fit id of exactly the limit and refuse a longer one`() {

        fun line(fitId: String) = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>$fitId<MEMO>X</STMTTRN>")
        val atLimit = "1".repeat(OfxReader.FIT_ID_MAX_LENGTH)

        assertThat(reader.read(line(atLimit).toByteArray()).transactions.single().fitId).isEqualTo(atLimit)

        assertThatThrownBy { reader.read(line("${atLimit}1").toByteArray()) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
    }

    @Test
    fun `should use the name field when the memo is missing and a statement without optional blocks`() {

        val content = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<NAME>Loja Exemplo</STMTTRN>")
            .replace("<DTSTART>20261101\n", "")

        val statement = reader.read(content.toByteArray())

        assertThat(statement.transactions.single().memo).isEqualTo("Loja Exemplo")
        assertThat(statement.startedOn).isNull()
        assertThat(statement.ledgerBalance).isNull()
    }

    @Test
    fun `should read a ledger balance without a date`() {

        val content = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>X</STMTTRN>")
            .replace("</BANKTRANLIST>", "</BANKTRANLIST><LEDGERBAL><BALAMT>-1.00</LEDGERBAL>")

        assertThat(reader.read(content.toByteArray()).ledgerBalance?.asOf).isNull()
    }

    @Test
    fun `should accept an amount of exactly the limit and refuse a longer one in a line and in the balance`() {

        val atLimit = "1".padStart(OfxReader.AMOUNT_MAX_LENGTH, '0')

        assertThat(reader.read(line(atLimit).toByteArray()).transactions.single().amount).isEqualByComparingTo("1")
        assertThat(reader.read(balance(atLimit).toByteArray()).ledgerBalance?.amount).isEqualByComparingTo("1")

        listOf(line("0$atLimit"), balance("0$atLimit")).forEach { content ->
            assertThatThrownBy { reader.read(content.toByteArray()) }
                .isInstanceOf(DomainException::class.java)
                .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
        }
    }

    @Test
    fun `should refuse an amount that does not fit in the database in a line and in the balance`() {

        val largest = "-9999999999999.99"

        assertThat(reader.read(line(largest).toByteArray()).transactions.single().amount).isEqualByComparingTo(largest)
        assertThat(reader.read(balance(largest).toByteArray()).ledgerBalance?.amount).isEqualByComparingTo(largest)

        listOf("10000000000000", "-10000000000000.00", "9999999999999.995").forEach { amount ->
            listOf(line(amount), balance(amount)).forEach { content ->
                assertThatThrownBy { reader.read(content.toByteArray()) }
                    .isInstanceOf(DomainException::class.java)
                    .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
            }
        }
    }

    @Test
    fun `should leave out the lines that are worth no cent and keep a zero balance`() {

        val content = card(
            """
            <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>0.00<FITID>1<MEMO>Zero</STMTTRN>
            <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-0.004<FITID>2<MEMO>Under a cent</STMTTRN>
            <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>0<FITID>3</STMTTRN>
            <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-0.005<FITID>4<MEMO>One cent</STMTTRN>
            """
        ).replace("</BANKTRANLIST>", "</BANKTRANLIST><LEDGERBAL><BALAMT>0.00</LEDGERBAL>")

        val statement = reader.read(content.toByteArray())

        assertThat(statement.transactions.map { it.fitId }).containsExactly("4")
        assertThat(statement.ledgerBalance?.amount).isEqualByComparingTo("0")
    }

    @Test
    fun `should keep an impossible installment as part of the name and accept the largest possible one`() {

        fun line(installment: String) = card(
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>Compra Exemplo - Parcela $installment</STMTTRN>"
        )

        val transaction = reader.read(line("${Int.MAX_VALUE}/${Int.MAX_VALUE}").toByteArray()).transactions.single()

        assertThat(transaction.name).isEqualTo("Compra Exemplo")
        assertThat(transaction.installment).isEqualTo(Int.MAX_VALUE)
        assertThat(transaction.installments).isEqualTo(Int.MAX_VALUE)

        listOf("3/2", "0/3", "1/0", "1/99999999999", "99999999999/3", "2147483648/3", "1/2147483648").forEach { installment ->
            val impossible = reader.read(line(installment).toByteArray()).transactions.single()

            assertThat(impossible.name).isEqualTo("Compra Exemplo - Parcela $installment")
            assertThat(impossible.installment).isNull()
            assertThat(impossible.installments).isNull()
        }
    }

    @Test
    fun `should refuse an amount in exponential notation`() {

        fun line(amount: String) = card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>$amount<FITID>1<MEMO>X</STMTTRN>")

        listOf("1E+999999999", "-1e9", "1.5E3").forEach { amount ->
            assertThatThrownBy { reader.read(line(amount).toByteArray()) }
                .isInstanceOf(DomainException::class.java)
                .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
        }

        val balance = line("-1.00").replace("</BANKTRANLIST>", "</BANKTRANLIST><LEDGERBAL><BALAMT>1E9</LEDGERBAL>")

        assertThatThrownBy { reader.read(balance.toByteArray()) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
    }

    @Test
    fun `should refuse a file that is not an ofx`() {

        assertThatThrownBy { reader.read(resource("not-an-ofx.txt")) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)

        assertThatThrownBy { reader.read(ByteArray(0)) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
    }

    @Test
    fun `should refuse an ofx of another type`() {

        assertThatThrownBy { reader.read(resource("investment-statement.ofx")) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", UNSUPPORTED_OFX_TYPE)
    }

    @Test
    fun `should refuse a line with missing or malformed fields`() {

        listOf(
            "<STMTTRN><TRNTYPE>DEBIT<TRNAMT>-1.00<FITID>1<MEMO>X</STMTTRN>",
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<FITID>1<MEMO>X</STMTTRN>",
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<MEMO>X</STMTTRN>",
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1</STMTTRN>",
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>2026ABCD<TRNAMT>-1.00<FITID>1<MEMO>X</STMTTRN>",
            "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>abc<FITID>1<MEMO>X</STMTTRN>"
        ).forEach { line ->
            assertThatThrownBy { reader.read(card(line).toByteArray()) }
                .isInstanceOf(DomainException::class.java)
                .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
        }
    }

    @Test
    fun `should ignore a closing transaction tag that has no open transaction`() {

        val stray = "</STMTTRN>\n".repeat(1000)
        val line = "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>1<MEMO>Loja Teste</STMTTRN>"

        val transactions = reader.read(card("$line\n$stray").toByteArray()).transactions

        assertThat(transactions).hasSize(1)
        assertThat(transactions[0].fitId).isEqualTo("1")
    }

    @Test
    fun `should refuse a file with more transactions than the limit and accept one at the limit`() {

        fun file(count: Int) = card(
            (1..count).joinToString("\n") {
                "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>-1.00<FITID>$it<MEMO>Loja Teste</STMTTRN>"
            }
        ).toByteArray()

        assertThat(reader.read(file(OfxReader.MAX_TRANSACTIONS)).transactions).hasSize(OfxReader.MAX_TRANSACTIONS)

        assertThatThrownBy { reader.read(file(OfxReader.MAX_TRANSACTIONS + 1)) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", INVALID_OFX_FILE)
    }

    private fun line(amount: String) =
        card("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>$amount<FITID>1<MEMO>X</STMTTRN>")

    private fun balance(amount: String) = line("-1.00")
        .replace("</BANKTRANLIST>", "</BANKTRANLIST><LEDGERBAL><BALAMT>$amount</LEDGERBAL>")

    private fun card(transactions: String) = """
        OFXHEADER:100
        ENCODING:UTF-8

        <OFX>
        <CREDITCARDMSGSRSV1>
        <CCSTMTTRNRS>
        <CCSTMTRS>
        <BANKTRANLIST>
        <DTSTART>20261101
        <DTEND>20261130
        $transactions
        </BANKTRANLIST>
        </CCSTMTRS>
        </CCSTMTTRNRS>
        </CREDITCARDMSGSRSV1>
        </OFX>
    """.trimIndent()

    private fun resource(name: String): ByteArray = requireNotNull(javaClass.getResourceAsStream("/ofx/$name")).readBytes()
}
