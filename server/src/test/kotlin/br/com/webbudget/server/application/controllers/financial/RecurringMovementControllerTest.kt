package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_VALUES
import br.com.webbudget.server.jooq.registration.tables.references.CARDS
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class RecurringMovementControllerTest : BaseRecurringMovementTest() {

    @Test
    fun `should require authentication and the financial role`() {

        authenticateAnonymously()

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isUnauthorized

        authenticateWithRoles("REGISTRATION")

        restTestClient.get().uri(ENDPOINT_URL).exchange().expectStatus().isForbidden
    }

    @Test
    fun `should create a recurring movement with its first value`() {

        create("Streaming", "FIXED", "39.90")
            .expectStatus().isCreated
            .expectHeader().value("Location") { location ->
                assertThat(location).matches("http://localhost:[0-9]+/private/v1/financial/recurring-movements/[0-9a-f-]{36}")
            }

        restTestClient.get().uri("$ENDPOINT_URL/${lastRecurringId()}").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Streaming")
            .jsonPath("$.type").isEqualTo("EXPENSE")
            .jsonPath("$.valueKind").isEqualTo("FIXED")
            .jsonPath("$.value").isEqualTo(39.9)
            .jsonPath("$.suggestedValue").isEqualTo(39.9)
            .jsonPath("$.installments").doesNotExist()
            .jsonPath("$.firstInstallment").isEqualTo(1)
            .jsonPath("$.nextInstallment").isEqualTo(1)
            .jsonPath("$.launchedInstallments").doesNotExist()
            .jsonPath("$.finished").isEqualTo(false)
            .jsonPath("$.active").isEqualTo(true)
            .jsonPath("$.classification.id").isEqualTo(EXPENSE_CLASSIFICATION)
            .jsonPath("$.costCenter.id").isEqualTo(COST_CENTER)

        restTestClient.get().uri("$ENDPOINT_URL/${UUID.randomUUID()}").exchange().expectStatus().isNotFound

        assertThat(dsl.fetchCount(RECURRING_VALUES)).isEqualTo(1)
    }

    @Test
    fun `should refuse an invalid recurring movement`() {

        create("Salary", "FIXED", "10.00", classification = EXPENSE_CLASSIFICATION, type = "INCOME")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("classification-type-mismatch")

        create("Streaming", "FIXED", "10.00", classification = INACTIVE_CLASSIFICATION)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("inactive-classification")

        create("Streaming", "FIXED", "10.00", costCenter = INACTIVE_COST_CENTER)
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("inactive-cost-center")

        create("Phone", "FIXED", "10.00", extra = """, "installments": 6, "firstInstallment": 7""")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("invalid-installments")

        create("Streaming", "FIXED", "10.00", classification = UUID.randomUUID().toString())
            .expectStatus().isNotFound

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"value": 0, "installments": 0}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.name").isEqualTo("is-null-or-blank")
            .jsonPath("$.parameters.type").isEqualTo("is-null")
            .jsonPath("$.parameters.valueKind").isEqualTo("is-null")
            .jsonPath("$.parameters.autoLaunch").isEqualTo("is-null")
            .jsonPath("$.parameters.value").isEqualTo("is-not-positive")
            .jsonPath("$.parameters.installments").isEqualTo("is-not-positive")

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS)).isZero()
    }

    @Test
    fun `should update, deactivate and delete a recurring movement without launches`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Streaming plus", active = false, installments = 12))
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Streaming plus")
            .jsonPath("$.active").isEqualTo(false)
            .jsonPath("$.installments").isEqualTo(12)
            .jsonPath("$.autoLaunch").isEqualTo(true)

        restTestClient.delete().uri("$ENDPOINT_URL/$id").exchange().expectStatus().isOk

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS)).isZero()
        assertThat(dsl.fetchCount(RECURRING_VALUES)).isZero()
    }

    @Test
    fun `should refuse more installments than the limit when creating a recurring movement`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 601""")
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.parameters.installments").isEqualTo("is-out-of-range")

        create("Phone", "FIXED", "100.00", extra = """, "installments": ${Int.MAX_VALUE}""")
            .expectStatus().isEqualTo(422)

        create("Phone", "FIXED", "100.00", extra = """, "firstInstallment": 601""")
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.parameters.firstInstallment").isEqualTo("is-out-of-range")

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS)).isZero()

        create("Phone", "FIXED", "100.00", extra = """, "installments": 600""").expectStatus().isCreated
    }

    @Test
    fun `should refuse more installments than the limit when updating a recurring movement`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 6""").expectStatus().isCreated
        val id = lastRecurringId()

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Phone", installments = 601))
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody().jsonPath("$.parameters.installments").isEqualTo("is-out-of-range")

        assertThat(dsl.select(RECURRING_MOVEMENTS.INSTALLMENTS).from(RECURRING_MOVEMENTS).fetchSingle().value1())
            .isEqualTo(6)

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Phone", installments = 600))
            .exchange()
            .expectStatus().isOk
    }

    @Test
    fun `should not delete a recurring movement that has launches but allow it after the launch is deleted`() {

        create("Streaming", "FIXED", "39.90").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk

        restTestClient.delete().uri("$ENDPOINT_URL/$id").exchange()
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("recurring-movement-with-launches")

        val movement = dsl.selectFrom(MOVEMENTS).fetchSingle().externalId
        restTestClient.delete().uri("/private/v1/financial/movements/$movement").exchange().expectStatus().isOk

        restTestClient.delete().uri("$ENDPOINT_URL/$id").exchange().expectStatus().isOk
    }

    @Test
    fun `should not reduce the installments below the ones already launched`() {

        create("Phone", "FIXED", "100.00", extra = """, "installments": 6""").expectStatus().isCreated
        val id = lastRecurringId()

        launch(OPEN_PERIOD, id).expectStatus().isOk
        launch(OTHER_OPEN_PERIOD, id).expectStatus().isOk

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Phone", installments = 1))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("invalid-installments")
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-recurring-movements.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should list and filter the recurring movements`() {

        assertNames("", "Salary", "Phone", "Electricity", "Streaming")
        assertNames("filter=stream", "Streaming")
        assertNames("filter=health", "Salary", "Phone", "Streaming")
        assertNames("type=INCOME", "Salary")
        assertNames("valueKinds=VARIABLE", "Electricity")
        assertNames("valueKinds=FIXED,VARIABLE", "Salary", "Phone", "Electricity", "Streaming")
        assertNames("active=false", "Salary")
        assertNames("active=true&finished=false", "Phone", "Electricity", "Streaming")
        assertNames("finished=true")
        assertNames("ended=true", "Salary")
        assertNames("ended=false", "Phone", "Electricity", "Streaming")
        assertNames("sort=valueKind,asc", "Salary", "Phone", "Streaming", "Electricity")
        assertNames("sort=valueKind,desc", "Electricity", "Salary", "Phone", "Streaming")
        assertNames("sort=name,asc", "Electricity", "Phone", "Salary", "Streaming")
        assertNames("sort=value,desc", "Salary", "Phone", "Electricity", "Streaming")
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-recurring-movements.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should tell which recurring movements were launched for a period and which ones finished`() {

        val phone = "a1c0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c03"

        launch(OPEN_PERIOD, phone).expectStatus().isOk

        restTestClient.get().uri("$ENDPOINT_URL?size=50&financialPeriod=$OPEN_PERIOD").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[?(@.name == 'Phone')].launchedInPeriod").isNotEmpty
            .jsonPath("$.content[?(@.name == 'Streaming')].launchedInPeriod").value<List<Any?>> { assertThat(it).containsExactly(null) }
            .jsonPath("$.content[?(@.name == 'Salary')].ended").isEqualTo(true)
            .jsonPath("$.content[?(@.name == 'Streaming')].ended").isEqualTo(false)

        dsl.update(RECURRING_MOVEMENTS)
            .set(RECURRING_MOVEMENTS.INSTALLMENTS, 1)
            .where(RECURRING_MOVEMENTS.EXTERNAL_ID.eq(UUID.fromString(phone)))
            .execute()

        assertNames("finished=true", "Phone")
        assertNames("ended=true", "Salary", "Phone")
        assertNames("ended=false", "Electricity", "Streaming")
        assertNames("finished=false", "Salary", "Electricity", "Streaming")
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-recurring-movements.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should page the recurring movements`() {

        restTestClient.get().uri("$ENDPOINT_URL?size=3&page=1").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(1)
            .jsonPath("$.page.totalElements").isEqualTo(4)
            .jsonPath("$.page.totalPages").isEqualTo(2)
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should suggest a card for an expense and filter by it`() {

        create("Life insurance", "FIXED", "59.90", extra = """, "card": "$CARD"""").expectStatus().isCreated
        val insurance = lastRecurringId()
        create("Streaming", "FIXED", "39.90").expectStatus().isCreated

        restTestClient.get().uri("$ENDPOINT_URL/$insurance").exchange()
            .expectBody()
            .jsonPath("$.card.id").isEqualTo(CARD)
            .jsonPath("$.card.name").isEqualTo("Financial test card")

        assertNames("cards=$CARD", "Life insurance")
        assertNames("cards=$OTHER_CARD")

        restTestClient.put()
            .uri("$ENDPOINT_URL/$insurance")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Life insurance", extra = """, "card": "$OTHER_CARD""""))
            .exchange()
            .expectStatus().isOk
            .expectBody().jsonPath("$.card.id").isEqualTo(OTHER_CARD)

        restTestClient.put()
            .uri("$ENDPOINT_URL/$insurance")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Life insurance"))
            .exchange()
            .expectStatus().isOk
            .expectBody().jsonPath("$.card").doesNotExist()
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should answer not found for unknown references and let an inactive one keep its inactive card`() {

        create("Life insurance", "FIXED", "59.90", extra = """, "card": "$CARD"""").expectStatus().isCreated
        val id = lastRecurringId()

        create("Streaming", "FIXED", "39.90", costCenter = UUID.randomUUID().toString()).expectStatus().isNotFound

        val unknown = UUID.randomUUID()

        listOf(
            """{"name": "A", "active": true, "autoLaunch": true, "classification": "$unknown", "costCenter": "$COST_CENTER"}""",
            """{"name": "A", "active": true, "autoLaunch": true, "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$unknown"}""",
            """{"name": "A", "active": true, "autoLaunch": true, "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$COST_CENTER", "card": "$unknown"}"""
        ).forEach { body ->
            restTestClient.put()
                .uri("$ENDPOINT_URL/$id")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .exchange()
                .expectStatus().isNotFound
        }

        dsl.update(CARDS).set(CARDS.ACTIVE, false).where(CARDS.ID.eq(9101L)).execute()

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Life insurance", active = false, extra = """, "card": "$CARD""""))
            .exchange()
            .expectStatus().isOk
            .expectBody().jsonPath("$.active").isEqualTo(false)

        restTestClient.put()
            .uri("$ENDPOINT_URL/$id")
            .contentType(MediaType.APPLICATION_JSON)
            .body(updateBody("Life insurance", extra = """, "card": "$CARD""""))
            .exchange()
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("inactive-card")
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should refuse a card for an income, an inactive card and an unknown card`() {

        create("Salary", "FIXED", "100.00", type = "INCOME", classification = INCOME_CLASSIFICATION, extra = """, "card": "$CARD"""")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("card-recurring-must-be-expense")

        dsl.update(CARDS).set(CARDS.ACTIVE, false).where(CARDS.ID.eq(9102L)).execute()

        create("Life insurance", "FIXED", "59.90", extra = """, "card": "$OTHER_CARD"""")
            .expectStatus().isBadRequest
            .expectBody().jsonPath("$.error").isEqualTo("inactive-card")

        create("Life insurance", "FIXED", "59.90", extra = """, "card": "${UUID.randomUUID()}"""")
            .expectStatus().isNotFound

        assertThat(dsl.fetchCount(RECURRING_MOVEMENTS)).isZero()
    }
}
