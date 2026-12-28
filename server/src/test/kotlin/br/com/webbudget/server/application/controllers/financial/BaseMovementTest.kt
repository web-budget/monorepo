package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.services.financial.MovementService
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import br.com.webbudget.server.utilities.assertTotal
import br.com.webbudget.server.utilities.postJson
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import java.math.BigDecimal

abstract class BaseMovementTest : BaseIntegrationTest() {

    @Autowired
    protected lateinit var dsl: DSLContext

    @Autowired
    protected lateinit var movementService: MovementService

    @Autowired
    protected lateinit var movementReferenceRepository: MovementReferenceRepository

    protected fun assertToPay(period: String, toPay: String, overdueExpenses: Int) {
        restTestClient.get()
            .uri("/private/v1/financial/financial-periods/$period/result")
            .exchange()
            .expectStatus().isOk
            .expectBody(Map::class.java)
            .value { body ->
                assertThat(BigDecimal(body!!["toPay"].toString())).isEqualByComparingTo(toPay)
                assertThat(body["overdueExpenses"]).isEqualTo(overdueExpenses)
            }
    }

    protected fun assertNames(query: String, vararg expected: String) {
        restTestClient.get()
            .uri("$ENDPOINT_URL?$query")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content[*].name").isEqualTo(expected.toList())
    }

    protected fun assertResult(period: String, revenues: String, expenses: String, result: String) {
        restTestClient.get()
            .uri("/private/v1/financial/financial-periods/$period/result")
            .exchange()
            .expectStatus().isOk
            .expectBody(Map::class.java)
            .value { body ->
                assertThat(BigDecimal(body!!["revenues"].toString())).isEqualByComparingTo(revenues)
                assertThat(BigDecimal(body["expenses"].toString())).isEqualByComparingTo(expenses)
                assertThat(BigDecimal(body["result"].toString())).isEqualByComparingTo(result)
            }
    }

    protected fun assertTotal(query: String, expected: Int) = restTestClient.assertTotal("$ENDPOINT_URL?$query", expected)

    protected fun balanceOf(walletId: Long): BigDecimal =
        dsl.select(WALLETS.CURRENT_BALANCE).from(WALLETS).where(WALLETS.ID.eq(walletId)).fetchSingle().value1()!!

    protected fun createMovement(body: String) = restTestClient.postJson(ENDPOINT_URL, body)

    protected fun pay(movement: String, wallet: String = WALLET, discount: String? = null) = restTestClient.patch()
        .uri("$ENDPOINT_URL/$movement/pay")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"wallet": "$wallet"${discount?.let { """, "discount": $it""" } ?: ""}}""")
        .exchange()

    protected fun undoPayment(movement: String) = restTestClient.patch()
        .uri("$ENDPOINT_URL/$movement/undo-payment")
        .exchange()

    protected fun paymentExtra(wallet: String = WALLET) = """, "payment": {"wallet": "$wallet"} """

    protected fun createBody(
        name: String = "Movement",
        type: String = "EXPENSE",
        value: String = "10.50",
        classification: String = EXPENSE_CLASSIFICATION,
        costCenter: String = HEALTH_COST_CENTER,
        period: String = OPEN_PERIOD,
        extra: String = ""
    ) = """
        {"name": "$name", "type": "$type", "value": $value, "financialPeriod": "$period",
         "classification": "$classification", "costCenter": "$costCenter"$extra}
    """.trimIndent()

    protected fun updateBody(
        name: String = "Movement",
        classification: String = EXPENSE_CLASSIFICATION,
        period: String? = OPEN_PERIOD,
        extra: String = ""
    ) = """
        {"name": "$name", "value": 10.50, "classification": "$classification",
         "costCenter": "$HOME_COST_CENTER"${period?.let { """, "financialPeriod": "$it"""" } ?: ""}$extra}
    """.trimIndent()

    companion object {
        const val ENDPOINT_URL = "/private/v1/financial/movements"

        const val GYM_ID = "4a26f975-c9a9-4231-958c-9b59ee55e04f"
        const val SALARY_ID = "655a0c7f-caf4-4213-be64-e28c5646e979"
        const val GROCERIES_ID = "c237997e-c784-429d-9d22-a9f5cc079822"

        const val OPEN_PERIOD = "2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
        const val CLOSED_PERIOD = "6531c609-577b-4a45-82a9-debe0b53eeab"
        const val EXPIRED_PERIOD = "6248abb7-a8ad-4d2b-a0a4-0417b98cb008"
        const val OPEN_PERIOD_DATABASE_ID = 9101L

        const val EXPENSE_CLASSIFICATION = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        const val INCOME_CLASSIFICATION = "fd17c780-50b0-4669-9c1c-272c6f5d3413"
        const val INACTIVE_CLASSIFICATION = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a03"

        const val HEALTH_COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        const val HOME_COST_CENTER = "bfe5413f-1cc6-46cb-967c-8a3b11046747"
        const val INACTIVE_COST_CENTER = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a04"

        const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        const val INACTIVE_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a02"
        const val OTHER_WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a05"
        const val WALLET_DATABASE_ID = 9101L
    }
}
