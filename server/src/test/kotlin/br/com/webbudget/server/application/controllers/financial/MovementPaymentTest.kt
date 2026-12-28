package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.CONCURRENT_UPDATE
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-movements.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MovementPaymentTest : BaseMovementTest() {

    @Autowired
    private lateinit var movementRepository: MovementRepository

    @Test
    fun `should pay an expense with a discount and debit the wallet`() {

        pay(GYM_ID, discount = "20.00")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("PAID")
            .jsonPath("$.overdue").isEqualTo(false)
            .jsonPath("$.payment.value").isEqualTo(320.00)
            .jsonPath("$.payment.discount").isEqualTo(20.00)
            .jsonPath("$.payment.valuePaid").isEqualTo(300.00)
            .jsonPath("$.payment.wallet.id").isEqualTo(WALLET)
            .jsonPath("$.payment.paidOn").isEqualTo(LocalDate.now().toString())

        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("-300.00")
        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(1)
    }

    @Test
    fun `should pay an income and credit the wallet even in an expired or past period`() {

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$GROCERIES_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET", "paidOn": "2024-01-02"}""")
            .exchange()
            .expectStatus().isOk

        createMovement(
            createBody(
                name = "Bonus",
                type = "INCOME",
                value = "500.00",
                classification = INCOME_CLASSIFICATION,
                period = EXPIRED_PERIOD
            )
        ).expectStatus().isCreated

        val bonus = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Bonus")).fetchSingle()

        pay(bonus.externalId.toString()).expectStatus().isOk

        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("410.10")

        val entries = dsl.selectFrom(WALLET_ENTRIES).orderBy(WALLET_ENTRIES.ID).fetch()

        assertThat(entries.map { it.direction }).containsExactly("DEBIT", "CREDIT")
        assertThat(entries.map { it.origin }).containsExactly("EXPENSE", "INCOME")
        assertThat(entries[1].previousBalance).isEqualByComparingTo("-89.90")
        assertThat(entries[1].resultingBalance).isEqualByComparingTo("410.10")
    }

    @Test
    fun `should accept a negative balance`() {

        pay(GYM_ID).expectStatus().isOk

        assertThat(balanceOf(WALLET_DATABASE_ID)).isNegative
    }

    @Test
    fun `should answer bad request when the payment is not valid`() {

        pay(GYM_ID, wallet = INACTIVE_WALLET)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("inactive-wallet")

        pay(GYM_ID, discount = "320.00")
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-discount")

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$GYM_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET", "paidOn": "${LocalDate.now().plusDays(1)}"}""")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("payment-date-in-future")
    }

    @Test
    fun `should answer unprocessable content when the payment form is not valid`() {

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$GYM_ID/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"discount": -1}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.discount").isEqualTo("is-negative")
    }

    @Test
    fun `should answer not found when paying with an unknown wallet or an unknown movement`() {

        pay(GYM_ID, wallet = UUID.randomUUID().toString()).expectStatus().isNotFound
        pay(UUID.randomUUID().toString()).expectStatus().isNotFound
    }

    @Test
    fun `should answer bad request when paying twice or in a closed period`() {

        pay(GYM_ID).expectStatus().isOk

        pay(GYM_ID)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")

        pay(SALARY_ID)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")

        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isEqualTo(1)
    }

    @Test
    fun `should undo the payment with a reversal and reopen the movement`() {

        pay(GYM_ID, discount = "20.00").expectStatus().isOk

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$GYM_ID/undo-payment")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("OPEN")
            .jsonPath("$.payment").doesNotExist()

        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("0")
        assertThat(dsl.fetchCount(PAYMENTS)).isZero()

        val entries = dsl.selectFrom(WALLET_ENTRIES).orderBy(WALLET_ENTRIES.ID).fetch()

        assertThat(entries.map { it.origin }).containsExactly("EXPENSE", "REVERSAL")
        assertThat(entries.map { it.direction }).containsExactly("DEBIT", "CREDIT")
        assertThat(entries[1].value).isEqualByComparingTo("300.00")
        assertThat(entries[1].previousBalance).isEqualByComparingTo("-300.00")
        assertThat(entries[1].resultingBalance).isEqualByComparingTo("0")

        pay(GYM_ID).expectStatus().isOk
    }

    @Test
    fun `should reverse an income by debiting the wallet`() {

        createMovement(
            createBody(name = "Bonus", type = "INCOME", classification = INCOME_CLASSIFICATION, extra = paymentExtra())
        ).expectStatus().isCreated

        val bonus = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Bonus")).fetchSingle()

        undoPayment(bonus.externalId.toString()).expectStatus().isOk

        val entries = dsl.selectFrom(WALLET_ENTRIES).orderBy(WALLET_ENTRIES.ID).fetch()

        assertThat(entries.map { it.direction }).containsExactly("CREDIT", "DEBIT")
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("0")
    }

    @Test
    fun `should answer bad request when undoing a payment that does not exist or in a closed period`() {

        undoPayment(GYM_ID)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-not-paid")

        pay(GYM_ID).expectStatus().isOk
        dsl.update(FINANCIAL_PERIODS).set(FINANCIAL_PERIODS.STATUS, "CLOSED")
            .where(FINANCIAL_PERIODS.ID.eq(OPEN_PERIOD_DATABASE_ID)).execute()

        undoPayment(GYM_ID)
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")
    }

    @Test
    fun `should delete a movement whose payment was undone and keep its entries`() {

        pay(GYM_ID).expectStatus().isOk
        undoPayment(GYM_ID).expectStatus().isOk

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isOk

        val entries = dsl.selectFrom(WALLET_ENTRIES).fetch()

        assertThat(entries).hasSize(2)
        assertThat(entries.map { it.idMovement }).containsOnlyNulls()
        assertThat(entries.map { it.name }).containsOnly("Gym")
    }

    @Test
    fun `should not delete a wallet that has entries in its statement`() {

        pay(GYM_ID).expectStatus().isOk

        restTestClient.delete()
            .uri("/private/v1/registration/wallets/$WALLET")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("wallet-has-entries")

        restTestClient.delete()
            .uri("/private/v1/registration/wallets/$OTHER_WALLET")
            .exchange()
            .expectStatus().isOk
    }

    @Test
    fun `should answer concurrent update to the second of two crossed payments of a movement`() {

        val first = findMovement(GYM_ID)
        val second = findMovement(GYM_ID)

        movementService.pay(first, paymentOfToday(), LocalDate.now())

        assertThatThrownBy { movementService.pay(second, paymentOfToday(), LocalDate.now()) }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", CONCURRENT_UPDATE)

        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(1)
        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isEqualTo(1)
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("-320.00")
    }

    @Test
    fun `should refuse the whole batch with concurrent update when a movement was paid meanwhile`() {

        val first = findMovement(GYM_ID)
        val stale = findMovement(GYM_ID)
        val untouched = findMovement(GROCERIES_ID)

        movementService.pay(first, paymentOfToday(), LocalDate.now())

        assertThatThrownBy {
            movementService.payAll(listOf(untouched to paymentOfToday(), stale to paymentOfToday()), LocalDate.now())
        }
            .isInstanceOf(DomainException::class.java)
            .hasFieldOrPropertyWithValue("error", CONCURRENT_UPDATE)

        assertThat(findMovement(GROCERIES_ID).status).isEqualTo(Movement.Status.OPEN)
        assertThat(dsl.fetchCount(PAYMENTS)).isEqualTo(1)
        assertThat(dsl.fetchCount(WALLET_ENTRIES)).isEqualTo(1)
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("-320.00")
    }

    private fun findMovement(externalId: String) = movementRepository.findByExternalId(UUID.fromString(externalId))!!

    private fun paymentOfToday() = Payment(
        movementReferenceRepository.findWallet(UUID.fromString(WALLET))!!,
        LocalDate.now()
    )

    @Test
    fun `should keep the balance of the wallet consistent with its last entry under concurrent payments`() {

        val classification = movementReferenceRepository.findClassification(UUID.fromString(EXPENSE_CLASSIFICATION))!!
        val costCenter = movementReferenceRepository.findCostCenter(UUID.fromString(HEALTH_COST_CENTER))!!
        val period = movementReferenceRepository.findFinancialPeriod(UUID.fromString(OPEN_PERIOD))!!
        val wallet = movementReferenceRepository.findWallet(UUID.fromString(WALLET))!!

        val movements = (1..8).map { number ->
            val movement = Movement(
                name = "Concurrent $number",
                type = Movement.Type.EXPENSE,
                value = BigDecimal("10.00"),
                dueDate = LocalDate.now(),
                classification = classification,
                costCenter = costCenter,
                financialPeriod = period
            )
            movementService.create(movement)
            movement
        }

        val executor = Executors.newFixedThreadPool(4)

        try {
            executor.invokeAll(
                movements.map { movement ->
                    Callable {
                        movementService.pay(movement, Payment(wallet, LocalDate.now()), LocalDate.now())
                    }
                }
            ).forEach { it.get() }
        } finally {
            executor.shutdown()
        }

        val entries = dsl.selectFrom(WALLET_ENTRIES).orderBy(WALLET_ENTRIES.ID).fetch()

        assertThat(entries).hasSize(8)
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("-80.00")
        assertThat(entries.last().resultingBalance).isEqualByComparingTo("-80.00")
        entries.zipWithNext().forEach { (previous, next) ->
            assertThat(next.previousBalance).isEqualByComparingTo(previous.resultingBalance)
        }
    }
}
