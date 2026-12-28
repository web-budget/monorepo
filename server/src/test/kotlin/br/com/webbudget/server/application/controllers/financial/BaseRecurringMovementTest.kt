package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec

abstract class BaseRecurringMovementTest : BaseIntegrationTest() {

    @Autowired
    protected lateinit var dsl: DSLContext

    protected fun create(
        name: String,
        valueKind: String,
        value: String,
        type: String = "EXPENSE",
        classification: String = EXPENSE_CLASSIFICATION,
        costCenter: String = COST_CENTER,
        extra: String = ""
    ) = restTestClient.post()
        .uri(ENDPOINT_URL)
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            """
            {"name": "$name", "type": "$type", "valueKind": "$valueKind", "value": $value, "autoLaunch": true,
             "classification": "$classification", "costCenter": "$costCenter"$extra}
            """.trimIndent()
        )
        .exchange()

    protected fun updateBody(name: String, active: Boolean = true, installments: Int? = null, extra: String = "") = """
        {"name": "$name", "active": $active, "autoLaunch": true, "installments": ${installments ?: "null"},
         "classification": "$EXPENSE_CLASSIFICATION", "costCenter": "$COST_CENTER"$extra}
    """.trimIndent()

    protected fun launch(period: String, vararg recurringMovements: String, value: String? = null): ResponseSpec {

        val items = recurringMovements.joinToString(",") { id ->
            if (value == null) """{"id": "$id"}""" else """{"id": "$id", "value": $value}"""
        }

        return restTestClient.post()
            .uri("$ENDPOINT_URL/launch")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"financialPeriod": "$period", "recurringMovements": [$items]}""")
            .exchange()
    }

    protected fun launchExtra(id: String, period: String, quantity: Int, value: String? = null): ResponseSpec =
        restTestClient.post()
            .uri("$ENDPOINT_URL/$id/launch-extra")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"financialPeriod": "$period", "quantity": $quantity${if (value != null) ", \"value\": $value" else ""}}""")
            .exchange()

    protected fun changeValue(id: String, value: String) {
        restTestClient.patch()
            .uri("$ENDPOINT_URL/$id/value")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"value": $value}""")
            .exchange()
            .expectStatus().isOk
    }

    protected fun lastRecurringId(): String = dsl.select(RECURRING_MOVEMENTS.EXTERNAL_ID)
        .from(RECURRING_MOVEMENTS)
        .orderBy(RECURRING_MOVEMENTS.ID.desc())
        .limit(1)
        .fetchSingle()
        .value1()
        .toString()

    protected fun movementValues(): List<String> = dsl.select(MOVEMENTS.VALUE).from(MOVEMENTS).fetch()
        .map { it.value1()!!.setScale(2).toPlainString() }

    protected fun assertNames(query: String, vararg expected: String) {

        val names = mutableListOf<String>()

        restTestClient.get()
            .uri("$ENDPOINT_URL?size=50&$query")
            .exchange()
            .expectStatus().isOk
            .expectBody(Map::class.java)
            .value { body ->
                @Suppress("UNCHECKED_CAST")
                (body!!["content"] as List<Map<String, Any?>>).mapTo(names) { it["name"] as String }
            }

        assertThat(names).containsExactly(*expected)
    }

    companion object {
        const val ENDPOINT_URL = "/private/v1/financial/recurring-movements"
        const val EXPENSE_CLASSIFICATION = "503cee43-583e-4df5-a9db-8bf049cf6a8d"
        const val INCOME_CLASSIFICATION = "fd17c780-50b0-4669-9c1c-272c6f5d3413"
        const val INACTIVE_CLASSIFICATION = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a03"
        const val COST_CENTER = "338c8eea-6d53-4e68-882d-cec57c0ac49f"
        const val INACTIVE_COST_CENTER = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a04"
        const val OPEN_PERIOD = "2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
        const val OTHER_OPEN_PERIOD = "6248abb7-a8ad-4d2b-a0a4-0417b98cb008"
        const val CLOSED_PERIOD = "6531c609-577b-4a45-82a9-debe0b53eeab"
        const val WALLET = "7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a01"
        const val CARD = "3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0b01"
        const val OTHER_CARD = "3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0b02"
    }
}
