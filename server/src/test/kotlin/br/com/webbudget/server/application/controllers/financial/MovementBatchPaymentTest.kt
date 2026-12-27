package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-movements.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-batch-payment-movements.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MovementBatchPaymentTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should pay three expenses by wallet in one call with the discount of each line`() {

        restTestClient.patch()
            .uri(BATCH_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """{"wallet": "$WALLET", "paidOn": "2024-12-15", "movements": [
                    {"id": "$WATER_ID", "discount": 10.00},
                    {"id": "$GYM_ID", "discount": 20.00},
                    {"id": "$GROCERIES_ID"}]}"""
            )
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(3)
            .jsonPath("$[0].id").isEqualTo(WATER_ID)
            .jsonPath("$[0].status").isEqualTo("PAID")
            .jsonPath("$[0].payment.valuePaid").isEqualTo(110.0)
            .jsonPath("$[1].id").isEqualTo(GYM_ID)
            .jsonPath("$[1].payment.valuePaid").isEqualTo(300.0)
            .jsonPath("$[2].id").isEqualTo(GROCERIES_ID)
            .jsonPath("$[2].payment.discount").isEqualTo(0)
            .jsonPath("$[2].payment.valuePaid").isEqualTo(89.9)

        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.STATUS.eq("PAID")).count()).isEqualTo(3)
        assertThat(dsl.selectFrom(PAYMENTS).fetch().map { it.paidOn }).containsOnly(LocalDate.of(2024, 12, 15))
        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isEqualTo(3)
        assertThat(walletBalance()).isEqualByComparingTo("-499.90")
    }

    @Test
    fun `should pay today and without discount when the date and the discount are absent`() {

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GROCERIES_ID"}]}""")
            .expectStatus().isOk

        val payment = dsl.selectFrom(PAYMENTS).fetchSingle()

        assertThat(payment.paidOn).isEqualTo(LocalDate.now())
        assertThat(payment.discount).isEqualByComparingTo("0")
    }

    @Test
    fun `should apply the rule of each line in a batch with an estimated movement`() {

        estimate(WATER_ID)

        batchPay(
            """{"wallet": "$WALLET", "movements": [
                {"id": "$WATER_ID", "value": 150.00, "discount": 10.00},
                {"id": "$GYM_ID", "discount": 20.00}]}"""
        )
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$[0].value").isEqualTo(150.0)
            .jsonPath("$[0].estimated").isEqualTo(false)
            .jsonPath("$[0].payment.discount").isEqualTo(10.0)
            .jsonPath("$[0].payment.valuePaid").isEqualTo(140.0)
            .jsonPath("$[1].value").isEqualTo(320.0)
            .jsonPath("$[1].payment.valuePaid").isEqualTo(300.0)

        assertThat(walletBalance()).isEqualByComparingTo("-440.00")

        val water = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(WATER_ID))).fetchSingle()
        val gym = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(GYM_ID))).fetchSingle()

        assertThat(water.value).isEqualByComparingTo("150.00")
        assertThat(water.estimated).isFalse()
        assertThat(gym.value).isEqualByComparingTo("320.00")
    }

    @Test
    fun `should refuse the whole batch when a line that is not estimated informs a value`() {

        estimate(WATER_ID)

        batchPay(
            """{"wallet": "$WALLET", "movements": [{"id": "$WATER_ID", "value": 150.00}, {"id": "$GYM_ID", "value": 330.00}]}"""
        )
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("batch-payment-refused")
            .jsonPath("$.parameters.lines.length()").isEqualTo(1)
            .jsonPath("$.parameters.lines[0].id").isEqualTo(GYM_ID)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("movement-not-estimated")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()

        val water = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(WATER_ID))).fetchSingle()

        assertThat(water.value).isEqualByComparingTo("120.00")
        assertThat(water.estimated).isTrue()
    }

    @Test
    fun `should receive two revenues into the wallet`() {

        batchPay(
            """{"wallet": "$WALLET", "movements": [{"id": "$FREELANCE_ID", "discount": 0}, {"id": "$REFUND_ID", "discount": 5.25}]}"""
        )
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(2)

        assertThat(dsl.selectFrom(WALLET_ENTRIES).fetch().map { it.direction }).containsOnly("CREDIT")
        assertThat(walletBalance()).isEqualByComparingTo("470.00")
    }

    @Test
    fun `should pay expenses by card creating a purchase in the open invoice of each period`() {

        dsl.update(INVOICES).set(INVOICES.STATUS, "OPEN").where(INVOICES.ID.eq(9102L)).execute()

        val purchasesBefore = dsl.fetchCount(CARD_PURCHASES)

        batchPay(
            """{"card": "$CARD", "movements": [{"id": "$GYM_ID", "discount": 20.00}, {"id": "$AUGUST_ID"}]}"""
        )
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$[0].payment.card.id").isEqualTo(CARD)
            .jsonPath("$[1].payment.card.id").isEqualTo(CARD)

        assertThat(dsl.fetchCount(CARD_PURCHASES)).isEqualTo(purchasesBefore + 2)
        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isZero()

        val gym = dsl.selectFrom(CARD_PURCHASES).where(CARD_PURCHASES.NAME.eq("Gym")).fetchSingle()
        val august = dsl.selectFrom(CARD_PURCHASES).where(CARD_PURCHASES.NAME.eq("August bill")).fetchSingle()

        assertThat(gym.idInvoice).isEqualTo(9101L)
        assertThat(gym.value).isEqualByComparingTo("300.00")
        assertThat(august.idInvoice).isEqualTo(9102L)
    }

    @Test
    fun `should pay thirty movements by card with at most 15 queries more than three`() {

        val three = statementsToPayByCard(3)
        val thirty = statementsToPayByCard(30)

        assertThat(thirty - three).isLessThanOrEqualTo(15)

        val purchases = dsl.selectFrom(CARD_PURCHASES).where(CARD_PURCHASES.NAME.startsWith("Card bill")).fetch()
        val paid = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.startsWith("Card bill")).fetch()

        assertThat(purchases.map { it.idMovement }).containsExactlyInAnyOrderElementsOf(paid.map { it.id })
        assertThat(paid.map { it.status to it.version?.toInt() }).containsOnly("PAID" to 1)
        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(33)
    }

    @Test
    fun `should refuse the whole batch when a line is already paid`() {

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$GROCERIES_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET"}""")
            .exchange()
            .expectStatus().isOk

        batchPay(
            """{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "$GROCERIES_ID"}, {"id": "$WATER_ID"}]}"""
        )
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("batch-payment-refused")
            .jsonPath("$.parameters.lines.length()").isEqualTo(1)
            .jsonPath("$.parameters.lines[0].id").isEqualTo(GROCERIES_ID)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("movement-already-paid")

        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(1)
        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Gym")).fetchSingle().status).isEqualTo("OPEN")
        assertThat(dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Water bill")).fetchSingle().status).isEqualTo("OPEN")
        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isEqualTo(1)
    }

    @Test
    fun `should list every refused line in the order of the request`() {

        batchPay(
            """{"wallet": "$WALLET", "movements": [
                {"id": "$WATER_ID", "discount": 120.00},
                {"id": "$GYM_ID"},
                {"id": "$GROCERIES_ID", "discount": 90.00}]}"""
        )
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines.length()").isEqualTo(2)
            .jsonPath("$.parameters.lines[0].id").isEqualTo(WATER_ID)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("invalid-discount")
            .jsonPath("$.parameters.lines[1].id").isEqualTo(GROCERIES_ID)
            .jsonPath("$.parameters.lines[1].error").isEqualTo("invalid-discount")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
        assertThat(walletBalance()).isEqualByComparingTo("0")
    }

    @Test
    fun `should refuse an invoice payment inside the batch`() {

        restTestClient.patch()
            .uri("/private/v1/financial/invoices/$OPEN_INVOICE/close")
            .exchange()
            .expectStatus().isOk

        val invoicePayment = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID_INVOICE.isNotNull).fetchSingle().externalId.toString()

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "$invoicePayment"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("batch-payment-refused")
            .jsonPath("$.parameters.lines.length()").isEqualTo(1)
            .jsonPath("$.parameters.lines[0].id").isEqualTo(invoicePayment)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("invoice-payment-not-batchable")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
    }

    @Test
    fun `should refuse a card line without an open invoice in the period of the movement`() {

        batchPay("""{"card": "$CARD", "movements": [{"id": "$GYM_ID"}, {"id": "$AUGUST_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines.length()").isEqualTo(1)
            .jsonPath("$.parameters.lines[0].id").isEqualTo(AUGUST_ID)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("no-open-invoice")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
        assertThat(dsl.fetchCount(CARD_PURCHASES)).isEqualTo(3)
    }

    @Test
    fun `should report the payment rules before the open invoice rule on a card line`() {

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$AUGUST_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET"}""")
            .exchange()
            .expectStatus().isOk

        batchPay("""{"card": "$CARD", "wallet": "$WALLET", "movements": [{"id": "$AUGUST_ID"}, {"id": "$GYM_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines[0].error").isEqualTo("movement-already-paid")
            .jsonPath("$.parameters.lines[1].error").isEqualTo("payment-requires-wallet-or-card")

        batchPay("""{"card": "$CARD", "movements": [{"id": "$AUGUST_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines[0].error").isEqualTo("movement-already-paid")
    }

    @Test
    fun `should refuse an invoice payment inside a card batch as not batchable`() {

        restTestClient.patch()
            .uri("/private/v1/financial/invoices/$OPEN_INVOICE/close")
            .exchange()
            .expectStatus().isOk

        val invoicePayment = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID_INVOICE.isNotNull).fetchSingle().externalId.toString()

        batchPay("""{"card": "$CARD", "movements": [{"id": "$GYM_ID"}, {"id": "$invoicePayment"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines.length()").isEqualTo(2)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("no-open-invoice")
            .jsonPath("$.parameters.lines[1].error").isEqualTo("invoice-payment-not-batchable")
    }

    @Test
    fun `should refuse a card payment of revenues line by line`() {

        batchPay("""{"card": "$CARD", "movements": [{"id": "$FREELANCE_ID"}, {"id": "$REFUND_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines.length()").isEqualTo(2)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("card-payment-only-for-expenses")
            .jsonPath("$.parameters.lines[1].error").isEqualTo("card-payment-only-for-expenses")
    }

    @Test
    fun `should report the problems of the common fields on every line`() {

        batchPay("""{"wallet": "$INACTIVE_WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "$WATER_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines.length()").isEqualTo(2)
            .jsonPath("$.parameters.lines[0].error").isEqualTo("inactive-wallet")
            .jsonPath("$.parameters.lines[1].error").isEqualTo("inactive-wallet")

        batchPay("""{"movements": [{"id": "$GYM_ID"}, {"id": "$WATER_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines[0].error").isEqualTo("payment-requires-wallet-or-card")
            .jsonPath("$.parameters.lines[1].error").isEqualTo("payment-requires-wallet-or-card")

        val tomorrow = LocalDate.now().plusDays(1)

        batchPay("""{"wallet": "$WALLET", "paidOn": "$tomorrow", "movements": [{"id": "$GYM_ID"}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.lines[0].error").isEqualTo("payment-date-in-future")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
    }

    @Test
    fun `should refuse a batch that mixes expenses and revenues`() {

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "$FREELANCE_ID"}]}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("batch-payment-mixed-types")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
    }

    @Test
    fun `should refuse a batch that repeats a movement`() {

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "$GYM_ID", "discount": 1}]}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("batch-payment-duplicated-movement")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
    }

    @Test
    fun `should validate the body of the batch`() {

        batchPay("""{"wallet": "$WALLET", "movements": []}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("field-validation-failed")
            .jsonPath("$.parameters.movements").isEqualTo("is-null-or-blank")

        batchPay("""{"wallet": "$WALLET"}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.movements").isEqualTo("is-null-or-blank")

        batchPay("""{"wallet": "$WALLET", "movements": [{"discount": 1}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("field-validation-failed")

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID", "discount": -1}]}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("field-validation-failed")
    }

    @Test
    fun `should answer not found for an unknown movement, wallet or card`() {

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}, {"id": "${UUID.randomUUID()}"}]}""")
            .expectStatus().isNotFound

        batchPay("""{"wallet": "${UUID.randomUUID()}", "movements": [{"id": "$GYM_ID"}]}""")
            .expectStatus().isNotFound

        batchPay("""{"card": "${UUID.randomUUID()}", "movements": [{"id": "$GYM_ID"}]}""")
            .expectStatus().isNotFound

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()
    }

    @Test
    fun `should keep the payment of a single movement working`() {

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$GYM_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET", "discount": 20.00}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("PAID")
            .jsonPath("$.payment.valuePaid").isEqualTo(300.0)

        assertThat(walletBalance()).isEqualByComparingTo("-300.00")
    }

    @Test
    fun `should require the financial role`() {

        authenticateWithRoles("REGISTRATION")

        batchPay("""{"wallet": "$WALLET", "movements": [{"id": "$GYM_ID"}]}""")
            .expectStatus().isForbidden
    }

    private fun batchPay(body: String): RestTestClient.ResponseSpec = restTestClient.patch()
        .uri(BATCH_URL)
        .contentType(MediaType.APPLICATION_JSON)
        .body(body)
        .exchange()

    private fun statementsToPayByCard(count: Int): Int {

        val lines = (1..count).joinToString { """{"id": "${openExpense("Card bill $count-$it")}"}""" }

        queryCounter.reset()

        batchPay("""{"card": "$CARD", "movements": [$lines]}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.length()").isEqualTo(count)
            .jsonPath("$[${count - 1}].name").isEqualTo("Card bill $count-$count")
            .jsonPath("$[${count - 1}].payment.invoice.status").isEqualTo("OPEN")

        return queryCounter.total()
    }

    private fun openExpense(name: String): UUID {

        val externalId = UUID.randomUUID()

        dsl.insertInto(MOVEMENTS)
            .set(MOVEMENTS.EXTERNAL_ID, externalId)
            .set(MOVEMENTS.VERSION, 0)
            .set(MOVEMENTS.CREATED_ON, LocalDateTime.now())
            .set(MOVEMENTS.NAME, name)
            .set(MOVEMENTS.TYPE, "EXPENSE")
            .set(MOVEMENTS.VALUE, BigDecimal.TEN)
            .set(MOVEMENTS.DUE_DATE, LocalDate.of(2024, 12, 10))
            .set(MOVEMENTS.STATUS, "OPEN")
            .set(MOVEMENTS.ID_FINANCIAL_PERIOD, 9101L)
            .set(MOVEMENTS.ID_CLASSIFICATION, 9101L)
            .set(MOVEMENTS.ID_COST_CENTER, 9101L)
            .execute()

        return externalId
    }

    private fun walletBalance() = dsl.select(WALLETS.CURRENT_BALANCE).from(WALLETS).where(WALLETS.ID.eq(9101L)).fetchSingle().value1()

    private fun estimate(id: String) {
        dsl.update(MOVEMENTS).set(MOVEMENTS.ESTIMATED, true).where(MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(id))).execute()
    }

    companion object {
        private const val MOVEMENTS_URL = "/private/v1/financial/movements"
        private const val BATCH_URL = "$MOVEMENTS_URL/pay"

        private const val GYM_ID = "4a26f975-c9a9-4231-958c-9b59ee55e04f"
        private const val GROCERIES_ID = "c237997e-c784-429d-9d22-a9f5cc079822"
        private const val WATER_ID = "5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b01"
        private const val FREELANCE_ID = "5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b02"
        private const val REFUND_ID = "5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b03"
        private const val AUGUST_ID = "5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b04"

        private const val CARD = "3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0b01"
        private const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        private const val INACTIVE_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a02"
        private const val OPEN_INVOICE = "8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4e01"
    }
}
