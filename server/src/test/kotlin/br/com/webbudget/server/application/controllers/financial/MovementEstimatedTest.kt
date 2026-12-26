package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.math.BigDecimal
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-movements.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MovementEstimatedTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @BeforeEach
    fun estimateGym() {
        dsl.update(MOVEMENTS).set(MOVEMENTS.ESTIMATED, true).where(MOVEMENTS.ID.eq(GYM_ROW)).execute()
    }

    @Test
    fun `should tell in the list and in the detail whether a movement is estimated`() {

        restTestClient.get().uri(MOVEMENTS_URL + "?sort=name").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].name").isEqualTo("Groceries")
            .jsonPath("$.content[0].estimated").isEqualTo(false)
            .jsonPath("$.content[1].name").isEqualTo("Gym")
            .jsonPath("$.content[1].estimated").isEqualTo(true)

        restTestClient.get().uri("$MOVEMENTS_URL/$GYM_ID").exchange()
            .expectBody()
            .jsonPath("$.estimated").isEqualTo(true)
    }

    @Test
    fun `should record the informed value and stop being estimated`() {

        informValue(GYM_ID, "412.35")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(412.35)
            .jsonPath("$.estimated").isEqualTo(false)
            .jsonPath("$.status").isEqualTo("OPEN")
            .jsonPath("$.name").isEqualTo("Gym")

        assertThat(gym().value).isEqualByComparingTo("412.35")
        assertThat(gym().estimated).isFalse()
    }

    @Test
    fun `should stop being estimated when the informed value is the estimate itself`() {

        informValue(GYM_ID, "320.00")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.estimated").isEqualTo(false)
    }

    @Test
    fun `should refuse to inform the value of a movement that is not estimated`() {

        informValue(GROCERIES_ID, "10.00")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-not-estimated")
    }

    @Test
    fun `should refuse to inform the value of a paid movement`() {

        pay(GYM_ID, """{"wallet": "$WALLET"}""").expectStatus().isOk

        informValue(GYM_ID, "10.00")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")
    }

    @Test
    fun `should refuse to inform the value of a movement in a closed period`() {

        dsl.update(MOVEMENTS).set(MOVEMENTS.ID_FINANCIAL_PERIOD, CLOSED_PERIOD_ROW).where(MOVEMENTS.ID.eq(GYM_ROW)).execute()

        informValue(GYM_ID, "10.00")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")
    }

    @Test
    fun `should validate the informed value`() {

        listOf("{}" to "is-null", """{"value": 0}""" to "is-not-positive", """{"value": -1}""" to "is-not-positive")
            .forEach { (body, error) ->
                restTestClient.patch()
                    .uri("$MOVEMENTS_URL/$GYM_ID/value")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .exchange()
                    .expectStatus().isEqualTo(422)
                    .expectBody()
                    .jsonPath("$.parameters.value").isEqualTo(error)
            }

        informValue(UUID.randomUUID().toString(), "10.00").expectStatus().isNotFound

        assertThat(gym().estimated).isTrue()
    }

    @Test
    fun `should keep the estimate when an edit does not change the value and drop it when it does`() {

        update("Gym club", "320.0", OPEN_PERIOD)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Gym club")
            .jsonPath("$.estimated").isEqualTo(true)

        update("Gym club", "321.00", OPEN_PERIOD)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.estimated").isEqualTo(false)
    }

    @Test
    fun `should keep the estimate when the movement moves to another period`() {

        update("Gym", "320.00", EXPIRED_PERIOD)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.estimated").isEqualTo(true)

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$GYM_ID/move")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"financialPeriod": "$OPEN_PERIOD"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.estimated").isEqualTo(true)
    }

    @Test
    fun `should pay an estimated movement for more than the estimate without discount`() {

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 400.00}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(400.0)
            .jsonPath("$.estimated").isEqualTo(false)
            .jsonPath("$.payment.discount").isEqualTo(0)
            .jsonPath("$.payment.valuePaid").isEqualTo(400.0)

        assertThat(gym().value).isEqualByComparingTo("400.00")
        assertThat(walletBalance()).isEqualByComparingTo("-400.00")
    }

    @Test
    fun `should pay an estimated movement for less than the estimate without discount`() {

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 250.00}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(250.0)
            .jsonPath("$.payment.discount").isEqualTo(0)
            .jsonPath("$.payment.valuePaid").isEqualTo(250.0)

        assertThat(walletBalance()).isEqualByComparingTo("-250.00")
    }

    @Test
    fun `should take the discount out of the informed value of an estimated movement`() {

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 100.00, "discount": 5.00}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(100.0)
            .jsonPath("$.payment.discount").isEqualTo(5.0)
            .jsonPath("$.payment.valuePaid").isEqualTo(95.0)

        assertThat(walletBalance()).isEqualByComparingTo("-95.00")
    }

    @Test
    fun `should confirm the estimate when an estimated movement is paid without a value`() {

        pay(GYM_ID, """{"wallet": "$WALLET"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(320.0)
            .jsonPath("$.estimated").isEqualTo(false)
    }

    @Test
    fun `should check the discount against the informed value`() {

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 4.00, "discount": 5.00}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-discount")

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 0}""")
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.value").isEqualTo("is-not-positive")

        assertThat(gym().value).isEqualByComparingTo("320.00")
        assertThat(gym().estimated).isTrue()
    }

    @Test
    fun `should refuse a value in the payment of a movement that is not estimated`() {

        pay(GROCERIES_ID, """{"wallet": "$WALLET", "value": 100.00}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-not-estimated")

        assertThat(dsl.fetchCount(PAYMENTS)).isZero()

        pay(GYM_ID, """{"wallet": "$WALLET"}""").expectStatus().isOk

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 100.00}""")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")
    }

    @Test
    fun `should refuse a value in the payment of a movement that is created already paid`() {

        restTestClient.post()
            .uri(MOVEMENTS_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """{"name": "Pharmacy", "type": "EXPENSE", "value": 50.00, "financialPeriod": "$OPEN_PERIOD",
                    "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$HEALTH_COST_CENTER",
                    "payment": {"wallet": "$WALLET", "value": 60.00}}"""
            )
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-not-estimated")

        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Pharmacy"))).isZero()
    }

    @Test
    fun `should reopen with the paid value and no estimate when the payment is undone`() {

        pay(GYM_ID, """{"wallet": "$WALLET", "value": 400.00}""").expectStatus().isOk

        restTestClient.patch()
            .uri("$MOVEMENTS_URL/$GYM_ID/undo-payment")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("OPEN")
            .jsonPath("$.value").isEqualTo(400.0)
            .jsonPath("$.estimated").isEqualTo(false)

        assertThat(walletBalance()).isEqualByComparingTo("0")
    }

    private fun informValue(id: String, value: String): ResponseSpec = restTestClient.patch()
        .uri("$MOVEMENTS_URL/$id/value")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"value": $value}""")
        .exchange()

    private fun pay(id: String, body: String): ResponseSpec = restTestClient.patch()
        .uri("$MOVEMENTS_URL/$id/pay")
        .contentType(MediaType.APPLICATION_JSON)
        .body(body)
        .exchange()

    private fun update(name: String, value: String, financialPeriod: String): ResponseSpec = restTestClient.put()
        .uri("$MOVEMENTS_URL/$GYM_ID")
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            """{"name": "$name", "value": $value, "financialPeriod": "$financialPeriod",
                "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$HEALTH_COST_CENTER"}"""
        )
        .exchange()

    private fun gym() = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.ID.eq(GYM_ROW)).fetchSingle()

    private fun walletBalance(): BigDecimal =
        dsl.select(WALLETS.CURRENT_BALANCE).from(WALLETS).where(WALLETS.ID.eq(9101L)).fetchSingle().value1()!!

    companion object {
        private const val MOVEMENTS_URL = "/private/v1/financial/movements"
        private const val GYM_ROW = 9101L
        private const val CLOSED_PERIOD_ROW = 9102L
        private const val GYM_ID = "4a26f975-c9a9-4231-958c-9b59ee55e04f"
        private const val GROCERIES_ID = "c237997e-c784-429d-9d22-a9f5cc079822"
        private const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        private const val OPEN_PERIOD = "2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
        private const val EXPIRED_PERIOD = "6248abb7-a8ad-4d2b-a0a4-0417b98cb008"
        private const val EXPENSE_CLASSIFICATION = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        private const val HEALTH_COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
    }
}
