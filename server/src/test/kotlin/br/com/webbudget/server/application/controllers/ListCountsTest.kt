package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_LAUNCHES
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_MOVEMENTS
import com.jayway.jsonpath.JsonPath
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDateTime
import java.util.UUID

class ListCountsTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    @Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-movements.sql")
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should count the movements of each tab as the listing does`() {

        dsl.update(MOVEMENTS).set(MOVEMENTS.STATUS, "PAID").where(MOVEMENTS.ID.eq(9102)).execute()

        assertCounts(
            path = "/financial/movements",
            tabs = mapOf("open" to "statuses=OPEN", "paid" to "statuses=PAID", "total" to ""),
            filters = listOf(
                "",
                "filter=Gym",
                "type=EXPENSE",
                "financialPeriods=2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a",
                "costCenter=bfe5413f-1cc6-46cb-967c-8a3b11046747",
                "classification=503cee43-583e-4df5-a9db-8bf049cf6a8d",
                "dueFrom=2024-08-01&dueTo=2099-12-31",
                "overdue=true",
                "overdue=false",
                "invoicePayments=false",
                "invoicePayments=true"
            ),
            ignoredSituation = "statuses=PAID"
        )
    }

    @Test
    @Sql("/sql/financial/clear-tables.sql", "/sql/financial/create-registration-data.sql", "/sql/financial/create-invoices.sql")
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should count the invoices of each tab as the listing does`() {

        dsl.update(INVOICES).set(INVOICES.STATUS, "PAID").where(INVOICES.ID.eq(9104)).execute()

        assertCounts(
            path = "/financial/invoices",
            tabs = mapOf("open" to "statuses=OPEN", "closed" to "statuses=CLOSED", "paid" to "statuses=PAID", "total" to ""),
            filters = listOf(
                "",
                "card=3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0b01",
                "financialPeriod=2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a"
            ),
            ignoredSituation = "statuses=PAID"
        )
    }

    @Test
    @Sql(
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-movements.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-recurring-movements.sql"
    )
    @Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
    fun `should count the recurring movements of each tab as the listing does`() {

        dsl.update(RECURRING_MOVEMENTS)
            .set(RECURRING_MOVEMENTS.ID_CARD, 9101)
            .where(RECURRING_MOVEMENTS.ID.eq(9101))
            .execute()

        dsl.insertInto(RECURRING_LAUNCHES)
            .set(RECURRING_LAUNCHES.EXTERNAL_ID, UUID.randomUUID())
            .set(RECURRING_LAUNCHES.VERSION, 0)
            .set(RECURRING_LAUNCHES.CREATED_ON, LocalDateTime.now())
            .set(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT, 9103)
            .set(RECURRING_LAUNCHES.ID_FINANCIAL_PERIOD, 9101)
            .set(RECURRING_LAUNCHES.INSTALLMENT, 12)
            .set(RECURRING_LAUNCHES.ID_MOVEMENT, 9101)
            .execute()

        assertCounts(
            path = "/financial/recurring-movements",
            tabs = mapOf("active" to "ended=false", "finished" to "ended=true", "total" to ""),
            filters = listOf(
                "",
                "type=EXPENSE",
                "filter=Phone",
                "valueKinds=FIXED",
                "active=true",
                "active=false",
                "finished=true",
                "finished=false",
                "cards=3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0b01"
            ),
            ignoredSituation = "ended=true"
        )
    }

    @Test
    @Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-financial-periods.sql")
    fun `should count the financial periods of each tab as the listing does`() {

        assertCounts(
            path = "/financial/financial-periods",
            tabs = mapOf("open" to "status=OPEN", "closed" to "status=CLOSED", "total" to "status=ALL"),
            filters = listOf("", "filter=07"),
            ignoredSituation = "status=CLOSED"
        )
    }

    @Test
    @Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-wallets.sql")
    fun `should count the wallets of each tab as the listing does`() {

        assertCounts(
            path = "/registration/wallets",
            tabs = ACTIVE_TABS,
            filters = listOf("", "filter=account"),
            ignoredSituation = "status=INACTIVE"
        )
    }

    @Test
    @Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-wallets.sql", "/sql/registration/create-cards.sql")
    fun `should count the cards of each tab as the listing does`() {

        assertCounts(
            path = "/registration/cards",
            tabs = ACTIVE_TABS,
            filters = listOf("", "filter=Bank", "filter=Infinite"),
            ignoredSituation = "status=INACTIVE"
        )
    }

    @Test
    @Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-classifications.sql")
    fun `should count the classifications of each tab as the listing does`() {

        assertCounts(
            path = "/registration/classifications",
            tabs = ACTIVE_TABS,
            filters = listOf("", "filter=casa"),
            ignoredSituation = "status=INACTIVE"
        )
    }

    @Test
    @Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-cost-centers.sql")
    fun `should count the cost centers of each tab as the listing does`() {

        assertCounts(
            path = "/registration/cost-centers",
            tabs = ACTIVE_TABS,
            filters = listOf("", "filter=Carro"),
            ignoredSituation = "status=INACTIVE"
        )
    }

    @Test
    @Sql("/sql/administration/clear-tables.sql", "/sql/administration/create-user.sql")
    fun `should count the users of each tab as the listing does`() {

        dsl.update(USERS).set(USERS.STATUS, "PENDING").where(USERS.EMAIL.eq("user@webbudget.com.br")).execute()
        dsl.update(USERS).set(USERS.STATUS, "BLOCKED").where(USERS.EMAIL.eq("other-user@webbudget.com.br")).execute()

        assertCounts(
            path = "/administration/users",
            tabs = mapOf(
                "pending" to "userStatus=PENDING",
                "approved" to "userStatus=APPROVED",
                "blocked" to "userStatus=BLOCKED",
                "total" to ""
            ),
            filters = listOf("", "filter=other", "status=ACTIVE"),
            ignoredSituation = "userStatus=BLOCKED"
        )
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "/financial/movements",
            "/financial/invoices",
            "/financial/recurring-movements",
            "/financial/financial-periods",
            "/registration/wallets",
            "/registration/cards",
            "/registration/classifications",
            "/registration/cost-centers",
            "/administration/users"
        ]
    )
    fun `should count with a single query besides the session ones`(path: String) {

        queryCounter.reset()
        fetch("/auth/session")
        val sessionSelects = queryCounter.selects()

        queryCounter.reset()
        fetch("$path/counts")

        assertThat(queryCounter.selects()).isEqualTo(sessionSelects + 1)
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "/financial/movements",
            "/financial/invoices",
            "/financial/recurring-movements",
            "/financial/financial-periods",
            "/registration/wallets",
            "/registration/cards",
            "/registration/classifications",
            "/registration/cost-centers",
            "/administration/users"
        ]
    )
    fun `should require the role of the listing to count`(path: String) {

        authenticateAnonymously()

        restTestClient.get().uri("$PREFIX$path/counts").exchange().expectStatus().isUnauthorized

        authenticateWithRoles("DASHBOARDS")

        restTestClient.get().uri("$PREFIX$path/counts").exchange().expectStatus().isForbidden
    }

    private fun assertCounts(path: String, tabs: Map<String, String>, filters: List<String>, ignoredSituation: String) {

        filters.forEach { filter ->

            val counts = fetch("$path/counts?$filter")
            val expected = tabs.mapValues { (_, situation) ->
                JsonPath.read<Int>(fetch("$path?$filter&$situation"), "$.page.totalElements")
            }

            assertThat(tabs.mapValues { (tab, _) -> JsonPath.read<Int>(counts, "$.$tab") })
                .describedAs("$path with $filter")
                .isEqualTo(expected)

            assertThat(fetch("$path/counts?$filter&$ignoredSituation")).isEqualTo(counts)
        }

        val unfiltered = fetch("$path/counts")

        tabs.keys.forEach { tab ->
            assertThat(JsonPath.read<Int>(unfiltered, "$.$tab")).describedAs("$path $tab").isPositive()
        }
    }

    private fun fetch(uri: String): String = restTestClient.get()
        .uri("$PREFIX$uri")
        .exchange()
        .expectStatus().isOk
        .expectBody(String::class.java)
        .returnResult()
        .responseBody!!

    private companion object {
        const val PREFIX = "/private/v1"

        val ACTIVE_TABS = mapOf("active" to "status=ACTIVE", "inactive" to "status=INACTIVE", "total" to "status=ALL")
    }
}
