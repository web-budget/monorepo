package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.utilities.assertTotal
import org.junit.jupiter.api.Test
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-movements.sql")
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MovementListingTest : BaseMovementTest() {

    @Test
    fun `should require authentication`() {

        authenticateAnonymously()

        restTestClient.get()
            .uri(ENDPOINT_URL)
            .exchange()
            .expectStatus().isUnauthorized
    }

    @Test
    fun `should require the financial role`() {

        authenticateWithRoles("REGISTRATION")

        restTestClient.get()
            .uri(ENDPOINT_URL)
            .exchange()
            .expectStatus().isForbidden
    }

    @Test
    fun `should list the movements with the calculated overdue flag`() {

        restTestClient.get()
            .uri(ENDPOINT_URL)
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(3)
            .jsonPath("$.content[0].name").isEqualTo("Groceries")
            .jsonPath("$.content[0].overdue").isEqualTo(false)
            .jsonPath("$.content[2].name").isEqualTo("Gym")
            .jsonPath("$.content[2].overdue").isEqualTo(true)
            .jsonPath("$.content[2].financialPeriod.expired").isEqualTo(true)
    }

    @Test
    fun `should list the cost center, the classification and the payment method of each movement`() {

        pay(GYM_ID).expectStatus().isOk

        restTestClient.get()
            .uri("$ENDPOINT_URL?sort=name,asc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[0].name").isEqualTo("Groceries")
            .jsonPath("$.content[0].paymentMethod").doesNotExist()
            .jsonPath("$.content[0].costCenter.id").isEqualTo(HOME_COST_CENTER)
            .jsonPath("$.content[0].costCenter.name").isEqualTo("Financial test home")
            .jsonPath("$.content[0].classification.id").isEqualTo(EXPENSE_CLASSIFICATION)
            .jsonPath("$.content[0].classification.name").isEqualTo("Financial test gym")
            .jsonPath("$.content[1].name").isEqualTo("Gym")
            .jsonPath("$.content[1].paymentMethod").isEqualTo("WALLET")
            .jsonPath("$.content[1].costCenter.name").isEqualTo("Financial test health")
    }

    @Test
    fun `should not find the movements by the cost center or the classification names`() {

        assertTotal("filter=health", 0)
        assertTotal("filter=TEST HOME", 0)
        assertTotal("filter=test gym", 0)
        assertTotal("filter=test salary", 0)
        assertTotal("filter=nothing", 0)
    }

    @Test
    fun `should find the movements by the name`() {

        assertTotal("filter=gym", 1)
        assertTotal("filter=GROCERIES", 1)
        assertTotal("filter=sal", 1)
        assertTotal("filter=nothing", 0)
    }

    @Test
    fun `should sort the movements by the cost center name`() {

        assertNames("sort=costCenter,asc", "Gym", "Groceries", "Salary")
        assertNames("sort=costCenter,desc", "Groceries", "Salary", "Gym")
    }

    @Test
    fun `should filter the movements`() {

        assertTotal("filter=GYM", 1)
        assertTotal("type=INCOME", 1)
        assertTotal("statuses=OPEN", 3)
        assertTotal("statuses=PAID", 0)
        assertTotal("overdue=true", 2)
        assertTotal("overdue=false", 1)
        assertTotal("classification=$EXPENSE_CLASSIFICATION", 2)
        assertTotal("costCenter=$HOME_COST_CENTER", 2)
        assertTotal("financialPeriods=$OPEN_PERIOD", 2)
        assertTotal("financialPeriods=$OPEN_PERIOD&financialPeriods=$CLOSED_PERIOD", 3)
        assertTotal("dueFrom=2024-07-06&dueTo=2024-12-30", 1)
        assertTotal("dueFrom=2024-07-05&dueTo=2024-07-05", 1)
    }

    @Test
    fun `should page and sort the movements`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?sort=value,desc&page=0&size=1")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("Salary")
            .jsonPath("$.page.totalPages").isEqualTo(3)
    }

    @Test
    fun `should find a movement by id`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/$GYM_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Gym")
            .jsonPath("$.type").isEqualTo("EXPENSE")
            .jsonPath("$.value").isEqualTo(320.00)
            .jsonPath("$.status").isEqualTo("OPEN")
            .jsonPath("$.overdue").isEqualTo(true)
            .jsonPath("$.classification.id").isEqualTo(EXPENSE_CLASSIFICATION)
            .jsonPath("$.costCenter.id").isEqualTo(HEALTH_COST_CENTER)
            .jsonPath("$.financialPeriod.id").isEqualTo(OPEN_PERIOD)
            .jsonPath("$.payment").doesNotExist()
    }

    @Test
    fun `should answer not found when the movement does not exist`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
    }
}
