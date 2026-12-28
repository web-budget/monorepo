package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class RecurringMovementValueTest : BaseRecurringMovementTest() {

    @Test
    fun `should keep the history of the values of a fixed recurring movement`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$id/value")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"value": 45.90, "reason": "Annual adjustment"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.value").isEqualTo(45.9)

        restTestClient.get().uri("$ENDPOINT_URL/$id/values").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)
            .jsonPath("$.content[0].value").isEqualTo(45.9)
            .jsonPath("$.content[0].reason").isEqualTo("Annual adjustment")
            .jsonPath("$.content[1].value").isEqualTo(39.9)
            .jsonPath("$.content[1].reason").isEqualTo("Valor inicial")
            .jsonPath("$.content[0].current").isEqualTo(true)
            .jsonPath("$.content[1].current").isEqualTo(false)
            .jsonPath("$.content[0].validFromPeriod").doesNotExist()

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$id/value")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"value": 0}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.parameters.value").isEqualTo("is-not-positive")
    }

    @Test
    fun `should tell the period each value started to apply`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        changeValue(id, "45.90")
        launch(OPEN_PERIOD, id).expectStatus().isOk
        changeValue(id, "50.00")
        launch(OTHER_OPEN_PERIOD, id).expectStatus().isOk
        changeValue(id, "55.00")

        restTestClient.get().uri("$ENDPOINT_URL/$id/values").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].value").isEqualTo(55.0)
            .jsonPath("$.content[0].current").isEqualTo(true)
            .jsonPath("$.content[0].validFromPeriod").doesNotExist()
            .jsonPath("$.content[1].value").isEqualTo(50.0)
            .jsonPath("$.content[1].validFromPeriod.id").isEqualTo(OTHER_OPEN_PERIOD)
            .jsonPath("$.content[1].validFromPeriod.name").isEqualTo("Financial test 08/2024")
            .jsonPath("$.content[1].validFromPeriod.startingAt").isEqualTo("2024-08-01")
            .jsonPath("$.content[2].value").isEqualTo(45.9)
            .jsonPath("$.content[2].validFromPeriod.id").isEqualTo(OPEN_PERIOD)
            .jsonPath("$.content[2].validFromPeriod.startingAt").isEqualTo("2024-12-01")
            .jsonPath("$.content[3].value").isEqualTo(39.9)
            .jsonPath("$.content[3].reason").isEqualTo("Valor inicial")
            .jsonPath("$.content[3].validFromPeriod").doesNotExist()
    }

    @Test
    fun `should list the values launched in each period of a recurring movement`() {

        create("Electricity", "VARIABLE", "150.00").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OTHER_OPEN_PERIOD, id, value = "98.40").expectStatus().isOk
        launch(OPEN_PERIOD, id, value = "120.10").expectStatus().isOk

        val paid = dsl.select(MOVEMENTS.EXTERNAL_ID).from(MOVEMENTS).where(MOVEMENTS.VALUE.eq(java.math.BigDecimal("120.10"))).fetchSingle().value1()

        restTestClient.patch()
            .uri("/private/v1/financial/movements/$paid/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET", "discount": 20.10}""")
            .exchange()
            .expectStatus().isOk

        restTestClient.get().uri("$ENDPOINT_URL/$id/launches").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)
            .jsonPath("$.content[0].financialPeriod.id").isEqualTo(OPEN_PERIOD)
            .jsonPath("$.content[0].financialPeriod.name").isEqualTo("Financial test 12/2024")
            .jsonPath("$.content[0].installment").isEqualTo(2)
            .jsonPath("$.content[0].movement").isEqualTo(paid.toString())
            .jsonPath("$.content[0].value").isEqualTo(120.1)
            .jsonPath("$.content[0].status").isEqualTo("PAID")
            .jsonPath("$.content[0].valuePaid").isEqualTo(100.0)
            .jsonPath("$.content[1].financialPeriod.id").isEqualTo(OTHER_OPEN_PERIOD)
            .jsonPath("$.content[1].installment").isEqualTo(1)
            .jsonPath("$.content[1].value").isEqualTo(98.4)
            .jsonPath("$.content[1].status").isEqualTo("OPEN")
            .jsonPath("$.content[1].valuePaid").doesNotExist()

        restTestClient.get().uri("$ENDPOINT_URL/${UUID.randomUUID()}/launches").exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should apply a new value only from the next launch`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        restTestClient.patch()
            .uri("$ENDPOINT_URL/$id/value")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"value": 50.00}""")
            .exchange()
            .expectStatus().isOk

        launch(OTHER_OPEN_PERIOD, id).expectStatus().isOk

        assertThat(movementValues()).containsExactlyInAnyOrder("39.90", "50.00")
    }

    @Test
    fun `should suggest the value paid for an estimated launch in the next one`() {

        create("Electricity", "VARIABLE", "100.00").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        val first = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId

        restTestClient.patch()
            .uri("/private/v1/financial/movements/$first/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET", "value": 80.00}""")
            .exchange()
            .expectStatus().isOk

        launch(OTHER_OPEN_PERIOD, id).expectBody()
            .jsonPath("$.launched[0].movement.value").isEqualTo(80.0)
            .jsonPath("$.launched[0].movement.estimated").isEqualTo(true)
    }

    @Test
    fun `should suggest the last paid value of a variable recurring movement`() {

        create("Electricity", "VARIABLE", "100.00").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectBody()
            .jsonPath("$.launched[0].movement.value").isEqualTo(100.0)
            .jsonPath("$.launched[0].movement.estimated").isEqualTo(true)

        val first = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId

        restTestClient.put()
            .uri("/private/v1/financial/movements/$first")
            .contentType(MediaType.APPLICATION_JSON)
            .body(
                """{"name": "Electricity", "value": 130.55, "financialPeriod": "$OPEN_PERIOD", "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$COST_CENTER"}"""
            )
            .exchange()
            .expectStatus().isOk

        restTestClient.patch()
            .uri("/private/v1/financial/movements/$first/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"wallet": "$WALLET"}""")
            .exchange()
            .expectStatus().isOk

        restTestClient.get().uri("$ENDPOINT_URL/$id").exchange()
            .expectBody()
            .jsonPath("$.value").isEqualTo(100.0)
            .jsonPath("$.suggestedValue").isEqualTo(130.55)

        launch(OTHER_OPEN_PERIOD, id).expectBody().jsonPath("$.launched[0].movement.value").isEqualTo(130.55)
    }

    @Test
    fun `should take the value of a variable recurring movement from the batch`() {

        create("Electricity", "VARIABLE", "100.00").expectStatus().isCreated

        launch(OPEN_PERIOD, lastRecurringId(), value = "87.30")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched[0].movement.value").isEqualTo(87.3)
            .jsonPath("$.launched[0].movement.estimated").isEqualTo(false)
    }
}
