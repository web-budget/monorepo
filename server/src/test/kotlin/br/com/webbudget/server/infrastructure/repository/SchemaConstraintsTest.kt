package br.com.webbudget.server.infrastructure.repository

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.domain.entities.registration.Classification
import br.com.webbudget.server.domain.entities.registration.Wallet
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.transaction.annotation.Transactional
import org.w3c.dom.Element
import javax.xml.parsers.DocumentBuilderFactory

class SchemaConstraintsTest : BaseContextTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @ParameterizedTest
    @CsvSource(
        delimiter = '|',
        value = [
            "wallets_external_id_key|UNIQUE (external_id)",
            "cards_external_id_key|UNIQUE (external_id)",
            "classifications_external_id_key|UNIQUE (external_id)",
            "financial_periods_external_id_key|UNIQUE (external_id)",
            "roles_name_key|UNIQUE (name)",
            "grants_id_user_id_role_key|UNIQUE (id_user, id_role)",
            "ck_financial_periods_on_dates|CHECK ((starting_at <= ending_at))"
        ]
    )
    fun `should declare the constraint`(constraint: String, definition: String) {
        assertThat(definitionOf(constraint)).isEqualTo(definition)
    }

    @Test
    fun `should not keep any unique on the id and external id pair of the tables of the first model`() {

        val redundant = dsl.fetch(
            """
            SELECT conrelid::regclass::text
            FROM pg_constraint
            WHERE contype = 'u'
              AND connamespace::regnamespace::text IN ('administration', 'registration')
              AND pg_get_constraintdef(oid) = 'UNIQUE (id, external_id)'
            """
        ).map { it.get(0, String::class.java) }

        assertThat(redundant).isEmpty()
    }

    @Test
    fun `should accept on each check exactly the values the application writes`() {

        assertThat(allowedValuesOf("ck_wallets_on_type"))
            .containsExactlyInAnyOrderElementsOf(Wallet.Type.entries.map { it.name })
        assertThat(allowedValuesOf("ck_classifications_on_type"))
            .containsExactlyInAnyOrderElementsOf(Classification.Type.entries.map { it.name })
        assertThat(allowedValuesOf("ck_import_lines_on_kind"))
            .containsExactlyInAnyOrderElementsOf(OfxTransactionKind.entries.map { it.name })
        assertThat(allowedValuesOf("ck_import_lines_on_ignore_reason")).containsExactlyInAnyOrder(
            ImportLine.PAYMENT_RECEIVED,
            ImportLine.IOF_PAIR,
            ImportLine.REFUND_PAIR,
            ImportLine.CREDIT,
            ImportLine.ALREADY_IMPORTED,
            ImportLine.ALREADY_REGISTERED
        )
    }

    @Test
    fun `should refuse a financial period that ends before it starts`() {
        assertThatThrownBy { insertPeriod(startingAt = "2030-02-01", endingAt = "2030-01-01") }
            .isInstanceOf(DataIntegrityViolationException::class.java)
            .hasMessageContaining("ck_financial_periods_on_dates")
    }

    @Test
    fun `should not install the unused uuid extension`() {
        assertThat(dsl.fetch("SELECT 1 FROM pg_extension WHERE extname = 'uuid-ossp'")).isEmpty()
    }

    @Test
    fun `should have applied every changeset through the master changelog`() {

        val applied = dsl.fetchValue(
            "SELECT count(*) FROM database_changelog WHERE filename = '$CHANGELOG' AND exectype = 'EXECUTED'"
        )

        assertThat(applied).isEqualTo(16L)
    }

    @Test
    @Transactional
    fun `should delete the repeated grants before making them unique`() {

        dsl.execute("ALTER TABLE administration.grants DROP CONSTRAINT grants_id_user_id_role_key")
        dsl.execute("ALTER TABLE administration.grants ADD CONSTRAINT grants_id_external_id_key UNIQUE (id, external_id)")
        val before = grantsOfTheAdmin()
        dsl.execute(
            """
            INSERT INTO administration.grants (external_id, version, created_on, id_user, id_role)
            SELECT gen_random_uuid(), 0, current_timestamp, id_user, id_role FROM administration.grants
            """
        )

        dsl.execute(textOf("27-1858-6", "sql"))

        assertThat(grantsOfTheAdmin()).isEqualTo(before)
        assertThat(definitionOf("grants_id_user_id_role_key")).isEqualTo("UNIQUE (id_user, id_role)")
    }

    @Test
    @Transactional
    fun `should name the table and the repeated values when a unique cannot be created`() {

        dsl.execute("ALTER TABLE registration.financial_periods DROP CONSTRAINT financial_periods_external_id_key")
        insertPeriod(startingAt = "2030-01-01", endingAt = "2030-01-31", name = "First")
        insertPeriod(startingAt = "2030-02-01", endingAt = "2030-02-28", name = "Second")

        assertThat(dsl.fetchValue(textOf("27-1858-4", "sqlCheck")) as String)
            .contains("registration.financial_periods", EXTERNAL_ID)
    }

    @Test
    @Transactional
    fun `should name the table and the unknown values when a check cannot be created`() {

        dsl.execute("ALTER TABLE registration.financial_periods DROP CONSTRAINT ck_financial_periods_on_dates")
        insertPeriod(startingAt = "2030-02-01", endingAt = "2030-01-01")

        assertThat(dsl.fetchValue(textOf("27-1858-15", "sqlCheck")) as String)
            .contains("registration.financial_periods", EXTERNAL_ID)
    }

    @Test
    fun `should let every precondition pass on a clean database`() {

        val preconditions = listOf(1, 2, 3, 4, 5, 11, 12, 13, 14, 15)

        assertThat(preconditions.map { dsl.fetchValue(textOf("27-1858-$it", "sqlCheck")) }).containsOnly("ok")
    }

    private fun insertPeriod(startingAt: String, endingAt: String, name: String = "Period") {
        dsl.execute(
            """
            INSERT INTO registration.financial_periods (external_id, version, created_on, name, starting_at, ending_at, status)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, '$name', '$startingAt', '$endingAt', 'OPEN')
            """
        )
    }

    private fun grantsOfTheAdmin(): Any? = dsl.fetchValue(
        """
        SELECT count(*) FROM administration.grants AS grants
        JOIN administration.users AS users ON users.id = grants.id_user
        WHERE users.email = 'admin@webbudget.com.br'
        """
    )

    private fun definitionOf(constraint: String): String =
        dsl.fetchValue("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = '$constraint'") as String

    private fun allowedValuesOf(constraint: String): List<String> =
        Regex("'([^']+)'").findAll(definitionOf(constraint)).map { it.groupValues[1] }.toList()

    private fun textOf(changeSetId: String, tag: String): String {

        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(javaClass.getResourceAsStream("/$CHANGELOG"))

        val changeSets = document.getElementsByTagName("changeSet")
        val changeSet = (0 until changeSets.length).map { changeSets.item(it) as Element }
            .first { it.getAttribute("id") == changeSetId }

        return changeSet.getElementsByTagName(tag).item(0).textContent.trim()
    }

    private companion object {
        const val CHANGELOG = "db/changelog/changes/2026/12/27-1858-schema-constraints.xml"
        const val EXTERNAL_ID = "8a1c1c52-2a4d-4a1e-9b57-000000000843"
    }
}
