package br.com.webbudget.server.infrastructure.repository

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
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
import org.junit.jupiter.params.provider.MethodSource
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
            "wallets_external_id_key|registration.wallets|UNIQUE (external_id)",
            "cards_external_id_key|registration.cards|UNIQUE (external_id)",
            "classifications_external_id_key|registration.classifications|UNIQUE (external_id)",
            "financial_periods_external_id_key|registration.financial_periods|UNIQUE (external_id)",
            "roles_name_key|administration.roles|UNIQUE (name)",
            "grants_id_user_id_role_key|administration.grants|UNIQUE (id_user, id_role)",
            "ck_financial_periods_on_dates|registration.financial_periods|CHECK ((starting_at <= ending_at))"
        ]
    )
    fun `should declare the constraint`(constraint: String, table: String, definition: String) {
        assertThat(definitionOf(constraint)).isEqualTo(definition)
        assertThat(dsl.fetchValue("SELECT conrelid::regclass::text FROM pg_constraint WHERE conname = '$constraint'")).isEqualTo(table)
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
        assertThat(allowedValuesOf("ck_financial_periods_on_status"))
            .containsExactlyInAnyOrderElementsOf(FinancialPeriodReference.Status.entries.map { it.name })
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
    fun `should index the statement by wallet and date and the foreign keys used to filter entries`() {

        val indexes = dsl.fetch(
            "SELECT indexname FROM pg_indexes WHERE schemaname = 'financial'"
        ).map { it.get(0, String::class.java) }

        assertThat(indexes)
            .contains(
                "ix_wallet_entries_on_wallet_and_created_on",
                "ix_movements_on_classification",
                "ix_movements_on_cost_center",
                "ix_card_purchases_on_classification",
                "ix_card_purchases_on_cost_center",
                "ix_movements_on_status"
            )
            .doesNotContain("ix_wallet_entries_on_wallet")

        val definition = dsl.fetchValue(
            "SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_wallet_entries_on_wallet_and_created_on'"
        ) as String

        assertThat(definition).endsWith("(id_wallet, created_on, id)")
    }

    @Test
    fun `should refuse a financial period that ends before it starts`() {
        assertThatThrownBy { dsl.execute(period("2030-02-01", "2030-01-01", "Refused")) }
            .isInstanceOf(DataIntegrityViolationException::class.java)
            .hasMessageContaining("ck_financial_periods_on_dates")
    }

    @Test
    fun `should not install the unused uuid extension`() {
        assertThat(dsl.fetch("SELECT 1 FROM pg_extension WHERE extname = 'uuid-ossp'")).isEmpty()
    }

    @Test
    @Transactional
    fun `should keep the uuid extension when something else depends on it`() {

        dsl.execute("""CREATE EXTENSION "uuid-ossp" WITH SCHEMA public""")

        assertThat(dsl.fetchValue(textOf("27-1858-16", "sqlCheck"))).isEqualTo("ok")

        dsl.execute("CREATE TABLE public.other_application (id uuid DEFAULT public.uuid_generate_v4())")

        assertThat(dsl.fetchValue(textOf("27-1858-16", "sqlCheck")) as String)
            .contains("other objects depend on it", "other_application")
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

    @ParameterizedTest
    @MethodSource("violations")
    @Transactional
    fun `should name the table and the offending value when a rule cannot be created`(violation: Violation) {

        violation.statements.forEach { dsl.execute(it) }

        assertThat(dsl.fetchValue(textOf("27-1858-${violation.changeSet}", "sqlCheck")) as String)
            .contains(violation.table, violation.offending)
    }

    @Test
    fun `should let every precondition pass on a clean database`() {

        val preconditions = listOf(1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 16)

        assertThat(preconditions.map { dsl.fetchValue(textOf("27-1858-$it", "sqlCheck")) }).containsOnly("ok")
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

    data class Violation(val changeSet: Int, val table: String, val offending: String, val statements: List<String>)

    private companion object {
        const val CHANGELOG = "db/changelog/changes/2026/12/27-1858-schema-constraints.xml"
        const val EXTERNAL_ID = "8a1c1c52-2a4d-4a1e-9b57-000000000843"

        @JvmStatic
        fun violations() = listOf(
            Violation(1, "registration.wallets", EXTERNAL_ID, listOf(without("registration.wallets", "wallets_external_id_key"), wallet("First", "PERSONAL"), wallet("Second", "PERSONAL"))),
            Violation(2, "registration.cards", EXTERNAL_ID, listOf(without("registration.cards", "cards_external_id_key"), card("0843"), card("1843"))),
            Violation(3, "registration.classifications", EXTERNAL_ID, listOf(without("registration.classifications", "classifications_external_id_key"), classification("First", "INCOME"), classification("Second", "INCOME"))),
            Violation(4, "registration.financial_periods", EXTERNAL_ID, listOf(without("registration.financial_periods", "financial_periods_external_id_key"), period("2030-01-01", "2030-01-31", "First"), period("2030-02-01", "2030-02-28", "Second"))),
            Violation(5, "administration.roles", "FINANCIAL", listOf(without("administration.roles", "roles_name_key"), "INSERT INTO administration.roles (external_id, version, created_on, name) VALUES ('$EXTERNAL_ID', 0, current_timestamp, 'FINANCIAL')")),
            Violation(11, "registration.wallets", "SAVINGS", listOf(without("registration.wallets", "ck_wallets_on_type"), wallet("First", "SAVINGS"))),
            Violation(12, "registration.classifications", "TRANSFER", listOf(without("registration.classifications", "ck_classifications_on_type"), classification("First", "TRANSFER"))),
            Violation(13, "financial.import_lines", "FEE", importLine(constraint = "ck_import_lines_on_kind", kind = "FEE", ignoreReason = "credit")),
            Violation(14, "financial.import_lines", "duplicated", importLine(constraint = "ck_import_lines_on_ignore_reason", kind = "REGULAR", ignoreReason = "duplicated")),
            Violation(15, "registration.financial_periods", EXTERNAL_ID, listOf(without("registration.financial_periods", "ck_financial_periods_on_dates"), period("2030-02-01", "2030-01-01", "First")))
        )

        private fun without(table: String, constraint: String) = "ALTER TABLE $table DROP CONSTRAINT $constraint"

        private fun wallet(name: String, type: String) =
            """
            INSERT INTO registration.wallets (external_id, version, created_on, name, type, current_balance, active)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, 'Schema $name', '$type', 0, TRUE)
            """

        private fun card(lastFourDigits: String) =
            """
            INSERT INTO registration.cards (external_id, version, created_on, active, name, last_four_digits, invoice_payment_day)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, TRUE, 'Schema card', '$lastFourDigits', 1)
            """

        private fun classification(name: String, type: String) =
            """
            INSERT INTO registration.classifications (external_id, version, created_on, active, name, type)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, TRUE, 'Schema $name', '$type')
            """

        private fun period(startingAt: String, endingAt: String, name: String) =
            """
            INSERT INTO registration.financial_periods (external_id, version, created_on, name, starting_at, ending_at, status)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, 'Schema $name', '$startingAt', '$endingAt', 'OPEN')
            """

        private fun importLine(constraint: String, kind: String, ignoreReason: String) = listOf(
            without("financial.import_lines", constraint),
            without("financial.import_lines", "fk_imports_on_import_lines"),
            """
            INSERT INTO financial.import_lines (external_id, version, created_on, id_import, position, posted_on, value, fit_id, description, name, kind, action, ignore_reason)
            VALUES ('$EXTERNAL_ID', 0, current_timestamp, 1, 843, '2030-01-01', 1, 'schema', 'Schema line', 'Schema line', '$kind', 'IGNORE', '$ignoreReason')
            """
        )
    }
}
