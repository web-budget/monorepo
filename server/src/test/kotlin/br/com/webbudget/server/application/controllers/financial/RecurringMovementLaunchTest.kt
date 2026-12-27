package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_LAUNCHES
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDate
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class RecurringMovementLaunchTest : BaseRecurringMovementTest() {

    @Test
    fun `should launch open movements due on the last day of the period with the installment in the name`() {

        create("Phone", "FIXED", "249.90", extra = """, "installments": 3""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(1)
            .jsonPath("$.launched[0].installment").isEqualTo(1)
            .jsonPath("$.launched[0].movement.name").isEqualTo("Phone 1/3")
            .jsonPath("$.launched[0].movement.status").isEqualTo("OPEN")
            .jsonPath("$.launched[0].movement.dueDate").isEqualTo("2024-12-31")
            .jsonPath("$.launched[0].movement.value").isEqualTo(249.9)
            .jsonPath("$.skipped.length()").isEqualTo(0)

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle()

        assertThat(movement.status).isEqualTo("OPEN")
        assertThat(movement.dueDate).isEqualTo(LocalDate.of(2024, 12, 31))
        assertThat(dsl.fetchCount(RECURRING_LAUNCHES)).isEqualTo(1)

        restTestClient.get().uri("$ENDPOINT_URL/$id").exchange()
            .expectBody()
            .jsonPath("$.launchedInstallments").isEqualTo(1)
            .jsonPath("$.nextInstallment").isEqualTo(2)
            .jsonPath("$.finished").isEqualTo(false)

        restTestClient.get().uri("/private/v1/financial/movements/${movement.externalId}").exchange()
            .expectBody()
            .jsonPath("$.recurringMovement.id").isEqualTo(id)
            .jsonPath("$.recurringMovement.card").doesNotExist()
    }

    @Test
    fun `should finish the recurring movement after the last installment and skip it`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 2, "firstInstallment": 2""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id)
            .expectBody()
            .jsonPath("$.launched[0].movement.name").isEqualTo("Phone 2/2")

        restTestClient.get().uri("$ENDPOINT_URL/$id").exchange()
            .expectBody()
            .jsonPath("$.finished").isEqualTo(true)
            .jsonPath("$.nextInstallment").doesNotExist()

        launch(OTHER_OPEN_PERIOD, id)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(0)
            .jsonPath("$.skipped[0].reason").isEqualTo("finished")
            .jsonPath("$.skipped[0].name").isEqualTo("Phone")
    }

    @Test
    fun `should launch the installments in sequence and keep the number when the last launch is deleted`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 12""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk
        launch(OTHER_OPEN_PERIOD, id)
            .expectBody()
            .jsonPath("$.launched[0].movement.name").isEqualTo("Phone 2/12")

        val last = dsl.selectFrom(MOVEMENTS).where(MOVEMENTS.NAME.eq("Phone 2/12")).fetchSingle().externalId

        restTestClient.delete().uri("/private/v1/financial/movements/$last").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(RECURRING_LAUNCHES)).isEqualTo(1)

        launch(OTHER_OPEN_PERIOD, id)
            .expectBody()
            .jsonPath("$.launched[0].movement.name").isEqualTo("Phone 2/12")
    }

    @Test
    fun `should not launch twice in the same period nor an inactive recurring movement`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()
        create("Gym", "FIXED", "120.00").expectStatus().isCreated
        val gym = lastRecurringId()

        restTestClient.put()
            .uri("$ENDPOINT_URL/$gym")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Gym", active = false))
            .exchange()
            .expectStatus().isOk

        launch(OPEN_PERIOD, streaming).expectStatus().isOk

        launch(OPEN_PERIOD, streaming, gym)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(0)
            .jsonPath("$.skipped[0].reason").isEqualTo("already-launched-in-period")
            .jsonPath("$.skipped[1].reason").isEqualTo("inactive")

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(1)
    }

    @Test
    fun `should launch the ones that can in a mixed batch`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()
        create("Salary", "FIXED", "8000.00", type = "INCOME", classification = INCOME_CLASSIFICATION)
            .expectStatus().isCreated
        val salary = lastRecurringId()

        launch(OPEN_PERIOD, streaming, salary)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(2)
            .jsonPath("$.launched[1].movement.type").isEqualTo("INCOME")
    }

    @Test
    fun `should refuse to launch in a closed period or with unknown ids`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()

        launch(CLOSED_PERIOD, streaming)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("financial-period-not-open")

        launch(UUID.randomUUID().toString(), streaming).expectStatus().isNotFound
        launch(OPEN_PERIOD, UUID.randomUUID().toString()).expectStatus().isNotFound

        restTestClient.post()
            .uri("$ENDPOINT_URL/launch")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"recurringMovements": []}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.financialPeriod").isEqualTo("is-null")
            .jsonPath("$.parameters.recurringMovements").isEqualTo("is-empty")

        assertThat(dsl.fetchCount(MOVEMENTS)).isZero()
    }

    @Test
    fun `should launch a recurring movement repeated in the batch only once and skip nothing`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()

        launch(OPEN_PERIOD, *Array(5) { streaming })
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(1)
            .jsonPath("$.skipped.length()").isEqualTo(0)

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(1)
    }

    @Test
    fun `should refuse a launch batch with more than 1000 items`() {

        val id = UUID.randomUUID().toString()

        launch(OPEN_PERIOD, *Array(1001) { id })
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.recurringMovements").isEqualTo("has-max-items-of-1000")

        assertThat(dsl.fetchCount(MOVEMENTS)).isZero()
    }

    @Test
    fun `should accept a launch batch with exactly 1000 items`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()

        launch(OPEN_PERIOD, *Array(1000) { streaming })
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(1)

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(1)
    }

    @Test
    fun `should refuse a value for a fixed recurring movement in the batch`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated

        launch(OPEN_PERIOD, lastRecurringId(), value = "10.00")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("launch-value-only-for-variable")
    }

    @Test
    fun `should launch the remaining installments in the same period and finish the recurring movement`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 4, "firstInstallment": 2""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        launchExtra(id, OPEN_PERIOD, 2)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(2)
            .jsonPath("$.launched[0].installment").isEqualTo(3)
            .jsonPath("$.launched[0].movement.name").isEqualTo("Phone 3/4")
            .jsonPath("$.launched[0].movement.dueDate").isEqualTo("2024-12-31")
            .jsonPath("$.launched[1].installment").isEqualTo(4)
            .jsonPath("$.launched[1].movement.name").isEqualTo("Phone 4/4")
            .jsonPath("$.skipped.length()").isEqualTo(0)

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(3)
        assertThat(dsl.selectFrom(RECURRING_LAUNCHES).fetch().map { it.idFinancialPeriod }.toSet()).hasSize(1)

        restTestClient.get().uri("$ENDPOINT_URL/$id").exchange()
            .expectBody()
            .jsonPath("$.finished").isEqualTo(true)
            .jsonPath("$.launchedInstallments").isEqualTo(4)

        launchExtra(id, OPEN_PERIOD, 1)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("recurring-movement-finished")
    }

    @Test
    fun `should launch an endless recurring movement twice in the same period and keep the batch skipping it`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        launchExtra(id, OPEN_PERIOD, 1)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(1)
            .jsonPath("$.launched[0].installment").isEqualTo(2)
            .jsonPath("$.launched[0].movement.name").isEqualTo("Streaming")
            .jsonPath("$.launched[0].movement.status").isEqualTo("OPEN")

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(2)

        launch(OPEN_PERIOD, id)
            .expectBody()
            .jsonPath("$.launched.length()").isEqualTo(0)
            .jsonPath("$.skipped[0].reason").isEqualTo("already-launched-in-period")

        restTestClient.get().uri("$ENDPOINT_URL/$id/launches").exchange()
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(2)
            .jsonPath("$.content[0].financialPeriod.id").isEqualTo(OPEN_PERIOD)
            .jsonPath("$.content[1].financialPeriod.id").isEqualTo(OPEN_PERIOD)

        launchExtra(id, OTHER_OPEN_PERIOD, 12).expectStatus().isOk
        launchExtra(id, OTHER_OPEN_PERIOD, 13)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("launch-quantity-out-of-range")

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(14)
    }

    @Test
    fun `should limit the extra launch of an installment based recurring movement to the endless limit`() {

        create("Financing", "FIXED", "100.00", extra = """, "installments": 600""").expectStatus().isCreated
        val id = lastRecurringId()

        launchExtra(id, OPEN_PERIOD, 13)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("launch-quantity-out-of-range")

        assertThat(dsl.fetchCount(MOVEMENTS)).isZero()

        launchExtra(id, OPEN_PERIOD, 12).expectStatus().isOk

        assertThat(dsl.fetchCount(MOVEMENTS)).isEqualTo(12)
    }

    @Test
    fun `should refuse an extra launch above what is left or below one`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 4, "firstInstallment": 3""").expectStatus().isCreated
        val id = lastRecurringId()

        launchExtra(id, OPEN_PERIOD, 3)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("launch-quantity-out-of-range")

        launchExtra(id, OPEN_PERIOD, 0)
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.parameters.quantity").isEqualTo("is-not-positive")

        assertThat(dsl.fetchCount(MOVEMENTS)).isZero()

        launchExtra(id, OPEN_PERIOD, 2).expectStatus().isOk
    }

    @Test
    fun `should refuse an extra launch in a closed period, of an inactive recurring movement or with unknown ids`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val streaming = lastRecurringId()
        create("Gym", "FIXED", "120.00").expectStatus().isCreated
        val gym = lastRecurringId()

        restTestClient.put()
            .uri("$ENDPOINT_URL/$gym")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Gym", active = false))
            .exchange()
            .expectStatus().isOk

        launchExtra(streaming, CLOSED_PERIOD, 1)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("financial-period-not-open")

        launchExtra(gym, OPEN_PERIOD, 1)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("recurring-movement-inactive")

        launchExtra(UUID.randomUUID().toString(), OPEN_PERIOD, 1).expectStatus().isNotFound
        launchExtra(streaming, UUID.randomUUID().toString(), 1).expectStatus().isNotFound

        restTestClient.post()
            .uri("$ENDPOINT_URL/$streaming/launch-extra")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.financialPeriod").isEqualTo("is-null")
            .jsonPath("$.parameters.quantity").isEqualTo("is-null")

        assertThat(dsl.fetchCount(MOVEMENTS)).isZero()
    }

    @Test
    fun `should take a value in an extra launch only for a variable recurring movement`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated

        launchExtra(lastRecurringId(), OPEN_PERIOD, 1, value = "10.00")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("launch-value-only-for-variable")

        create("Electricity", "VARIABLE", "150.00").expectStatus().isCreated
        val electricity = lastRecurringId()

        launchExtra(electricity, OPEN_PERIOD, 2, value = "98.40")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched[0].movement.value").isEqualTo(98.4)
            .jsonPath("$.launched[0].movement.estimated").isEqualTo(false)
            .jsonPath("$.launched[1].movement.value").isEqualTo(98.4)
            .jsonPath("$.launched[1].movement.estimated").isEqualTo(false)

        launchExtra(electricity, OPEN_PERIOD, 1)
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.launched[0].movement.value").isEqualTo(150.0)
            .jsonPath("$.launched[0].movement.estimated").isEqualTo(true)
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should pay the launched installment by card into the invoice of the period of the movement`() {

        create("Phone", "FIXED", "249.90", extra = """, "installments": 3, "card": "$CARD"""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId

        restTestClient.get().uri("/private/v1/financial/movements/$movement").exchange()
            .expectBody()
            .jsonPath("$.recurringMovement.id").isEqualTo(id)
            .jsonPath("$.recurringMovement.name").isEqualTo("Phone")
            .jsonPath("$.recurringMovement.card.id").isEqualTo(CARD)

        restTestClient.patch()
            .uri("/private/v1/financial/movements/$movement/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"card": "$CARD"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("PAID")
            .jsonPath("$.payment.card.id").isEqualTo(CARD)

        val purchase = dsl.selectFrom(CARD_PURCHASES).where(CARD_PURCHASES.NAME.eq("Phone 1/3")).fetchSingle()

        assertThat(purchase.value).isEqualByComparingTo("249.90")
        assertThat(purchase.idInvoice).isEqualTo(9101L)

        restTestClient.get().uri("/private/v1/financial/card-purchases").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[?(@.name == 'Phone 1/3')].recurringMovement.id").isEqualTo(listOf(id))
            .jsonPath("$.content[?(@.name == 'Phone 1/3')].recurringMovement.installment").isEqualTo(listOf(1))
            .jsonPath("$.content[?(@.name == 'Phone 1/3')].recurringMovement.installments").isEqualTo(listOf(3))

        restTestClient.get().uri("/private/v1/financial/card-purchases/${purchase.externalId}").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.recurringMovement.name").isEqualTo("Phone")
            .jsonPath("$.recurringMovement.installment").isEqualTo(1)
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should refuse to pay the installment by card without an open invoice and keep it open`() {

        create("Phone", "FIXED", "249.90", extra = """, "installments": 3, "card": "$CARD"""").expectStatus().isCreated

        launch(OTHER_OPEN_PERIOD, lastRecurringId()).expectStatus().isOk

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId

        restTestClient.patch()
            .uri("/private/v1/financial/movements/$movement/pay")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"card": "$CARD"}""")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("no-open-invoice")

        assertThat(dsl.selectFrom(MOVEMENTS).fetchSingle().status).isEqualTo("OPEN")
        assertThat(dsl.fetchCount(CARD_PURCHASES)).isZero()
    }
}
