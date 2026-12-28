package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDate
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-movements.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MovementControllerTest : BaseMovementTest() {

    @Test
    fun `should create the movement due today when no due date is given`() {

        createMovement(createBody(name = "Rent")).expectStatus().isCreated
            .expectHeader().value("Location") { location ->
                assertThat(location).matches("http://localhost:[0-9]+/private/v1/financial/movements/[0-9a-f-]{36}")
            }

        val created = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Rent")).fetchSingle()

        assertThat(created.dueDate).isEqualTo(LocalDate.now())
        assertThat(created.status).isEqualTo("OPEN")
        assertThat(created.type).isEqualTo("EXPENSE")
        assertThat(created.version).isEqualTo(0.toShort())
    }

    @Test
    fun `should create the movement with a due date and an income`() {

        createMovement(
            createBody(
                name = "Bonus",
                type = "INCOME",
                classification = INCOME_CLASSIFICATION,
                extra = """, "dueDate": "2099-05-10", "description": "Yearly bonus" """
            )
        ).expectStatus().isCreated

        val created = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Bonus")).fetchSingle()

        assertThat(created.dueDate).isEqualTo(LocalDate.of(2099, 5, 10))
        assertThat(created.description).isEqualTo("Yearly bonus")
    }

    @Test
    fun `should answer unprocessable content when the required fields are missing`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": " ", "value": 0}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.name").isEqualTo("is-null-or-blank")
            .jsonPath("$.parameters.type").isEqualTo("is-null")
            .jsonPath("$.parameters.value").isEqualTo("is-not-positive")
            .jsonPath("$.parameters.financialPeriod").isEqualTo("is-null")
            .jsonPath("$.parameters.classification").isEqualTo("is-null")
            .jsonPath("$.parameters.costCenter").isEqualTo("is-null")
    }

    @Test
    fun `should answer not found when a reference of the movement does not exist`() {

        createMovement(createBody(classification = UUID.randomUUID().toString())).expectStatus().isNotFound
        createMovement(createBody(costCenter = UUID.randomUUID().toString())).expectStatus().isNotFound
        createMovement(createBody(period = UUID.randomUUID().toString())).expectStatus().isNotFound
    }

    @Test
    fun `should answer bad request when the classification has another type`() {

        createMovement(createBody(classification = INCOME_CLASSIFICATION))
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("classification-type-mismatch")
    }

    @Test
    fun `should answer bad request when the classification or the cost center is not active`() {

        createMovement(createBody(classification = INACTIVE_CLASSIFICATION))
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("inactive-classification")

        createMovement(createBody(costCenter = INACTIVE_COST_CENTER))
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("inactive-cost-center")
    }

    @Test
    fun `should answer bad request when the financial period is closed`() {

        createMovement(createBody(period = CLOSED_PERIOD))
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")
    }

    @Test
    fun `should create the movement already paid`() {

        createMovement(createBody(name = "Rent", value = "100.00", extra = paymentExtra()))
            .expectStatus().isCreated

        val created = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Rent")).fetchSingle()

        assertThat(created.status).isEqualTo("PAID")
        assertThat(balanceOf(WALLET_DATABASE_ID)).isEqualByComparingTo("-100.00")

        val entry = dsl.selectFrom(WALLET_ENTRIES).where(WALLET_ENTRIES.ID_WALLET.eq(WALLET_DATABASE_ID)).fetchSingle()

        assertThat(entry.direction).isEqualTo("DEBIT")
        assertThat(entry.origin).isEqualTo("EXPENSE")
        assertThat(entry.name).isEqualTo("Rent")
        assertThat(entry.previousBalance).isEqualByComparingTo("0")
        assertThat(entry.resultingBalance).isEqualByComparingTo("-100.00")
        assertThat(entry.idMovement).isEqualTo(created.id)
        assertThat(entry.idFinancialPeriod).isEqualTo(OPEN_PERIOD_DATABASE_ID)
    }

    @Test
    fun `should not create the movement when the payment is invalid`() {

        createMovement(createBody(name = "Rent", extra = paymentExtra(wallet = INACTIVE_WALLET)))
            .expectStatus().isBadRequest

        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.NAME.eq("Rent"))).isZero()
    }

    @Test
    fun `should update the movement`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(name = "Gym renamed", extra = """, "dueDate": "2025-01-10" """))
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Gym renamed")
            .jsonPath("$.value").isEqualTo(10.5)
            .jsonPath("$.dueDate").isEqualTo("2025-01-10")
            .jsonPath("$.costCenter.id").isEqualTo(HOME_COST_CENTER)

        val updated = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Gym renamed")).fetchSingle()

        assertThat(updated.version).isEqualTo(1.toShort())
        assertThat(updated.lastUpdate).isNotNull
    }

    @Test
    fun `should keep the due date when the update does not send one`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody())
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.dueDate").isEqualTo("2024-12-30")
    }

    @Test
    fun `should move the movement to another open period when updating it`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(name = "Gym moved", period = EXPIRED_PERIOD))
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Gym moved")
            .jsonPath("$.financialPeriod.id").isEqualTo(EXPIRED_PERIOD)

        restTestClient.get()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.financialPeriod.id").isEqualTo(EXPIRED_PERIOD)
    }

    @Test
    fun `should keep the period when the update sends the same one`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(name = "Gym same period", period = OPEN_PERIOD))
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.financialPeriod.id").isEqualTo(OPEN_PERIOD)
    }

    @Test
    fun `should answer bad request when updating to a closed period`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(period = CLOSED_PERIOD))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("move-target-not-open")

        restTestClient.get()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.financialPeriod.id").isEqualTo(OPEN_PERIOD)
    }

    @Test
    fun `should not move a movement out of a closed period when updating it`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$SALARY_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(classification = INCOME_CLASSIFICATION, period = OPEN_PERIOD))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")
    }

    @Test
    fun `should not move a paid movement when updating it`() {

        pay(GYM_ID).expectStatus().isOk

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(period = EXPIRED_PERIOD))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")
    }

    @Test
    fun `should answer unprocessable content when the update does not send the period`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(period = null))
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.financialPeriod").isEqualTo("is-null")
    }

    @Test
    fun `should answer not found when updating to an unknown period`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(period = UUID.randomUUID().toString()))
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should answer bad request when updating with a classification of another type`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(classification = INCOME_CLASSIFICATION))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("classification-type-mismatch")
    }

    @Test
    fun `should answer bad request when updating a movement of a closed period`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$SALARY_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody(classification = INCOME_CLASSIFICATION))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("financial-period-not-open")
    }

    @Test
    fun `should answer not found when updating or deleting an unknown movement`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody())
            .exchange()
            .expectStatus().isNotFound

        restTestClient.delete()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should delete an open movement`() {

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isOk

        assertThat(dsl.fetchCount(MOVEMENTS, MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(GYM_ID)))).isZero()
    }

    @Test
    fun `should not change nor delete a paid movement`() {

        pay(GYM_ID).expectStatus().isOk

        restTestClient.put()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody())
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("movement-already-paid")
    }

    @Test
    fun `should report the provisional result of the period with the paid values only`() {

        assertResult(OPEN_PERIOD, "0", "0", "0")

        pay(GYM_ID, discount = "20.00").expectStatus().isOk
        createMovement(
            createBody(
                name = "Bonus",
                type = "INCOME",
                value = "1000.00",
                classification = INCOME_CLASSIFICATION,
                extra = paymentExtra()
            )
        ).expectStatus().isCreated

        assertResult(OPEN_PERIOD, "1000.00", "300.00", "700.00")
        assertResult(EXPIRED_PERIOD, "0", "0", "0")

        undoPayment(GYM_ID).expectStatus().isOk

        assertResult(OPEN_PERIOD, "1000.00", "0", "1000.00")
    }

    @Test
    fun `should answer not found for the result of an unknown period`() {

        restTestClient.get()
            .uri("/private/v1/financial/financial-periods/${UUID.randomUUID()}/result")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should report the open expenses to pay and how many of them are overdue`() {

        assertToPay(OPEN_PERIOD, "409.90", 1)
        assertToPay(CLOSED_PERIOD, "0", 0)

        pay(GYM_ID).expectStatus().isOk

        assertToPay(OPEN_PERIOD, "89.90", 0)
    }
}
