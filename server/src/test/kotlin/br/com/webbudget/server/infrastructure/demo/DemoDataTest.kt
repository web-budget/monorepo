package br.com.webbudget.server.infrastructure.demo

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.services.financial.CompositionService
import br.com.webbudget.server.domain.services.financial.OverviewService
import br.com.webbudget.server.domain.services.financial.PeriodDashboardService
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.MountableFile
import java.math.BigDecimal
import java.nio.file.Files
import java.nio.file.Path
import javax.sql.DataSource

class DemoDataTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Autowired
    private lateinit var dataSource: DataSource

    @Autowired
    private lateinit var postgres: PostgreSQLContainer

    @Autowired
    private lateinit var overviewService: OverviewService

    @Autowired
    private lateinit var periodDashboardService: PeriodDashboardService

    @Autowired
    private lateinit var compositionService: CompositionService

    @BeforeEach
    fun clearBefore() = clearTables()

    @AfterEach
    fun clearAfter() = clearTables()

    @Test
    fun `should load eight periods with the six before the current one closed`() {

        loadDemoData()

        val periods = dsl.fetch("SELECT status, starting_at <= (now() AT TIME ZONE 'America/Sao_Paulo')::date AND ending_at >= (now() AT TIME ZONE 'America/Sao_Paulo')::date AS is_current FROM registration.financial_periods ORDER BY starting_at")

        assertThat(periods).hasSize(8)
        assertThat(periods.map { it.get("status", String::class.java) }).containsExactly(
            "CLOSED", "CLOSED", "CLOSED", "CLOSED", "CLOSED", "CLOSED", "OPEN", "OPEN"
        )
        assertThat(periods.map { it.get("is_current", Boolean::class.java) }.indexOf(true)).isEqualTo(6)
    }

    @Test
    fun `should store in the period results the sum paid from wallets by type`() {

        loadDemoData()

        val mismatches = dsl.fetch(
            """
            SELECT periods.name
              FROM registration.financial_periods AS periods
              JOIN financial.period_results AS results ON results.id_financial_period = periods.id
             WHERE periods.status = 'CLOSED'
               AND (results.revenues <> (
                        SELECT COALESCE(SUM(payments.value_paid), 0)
                          FROM financial.payments AS payments
                          JOIN financial.movements AS movements ON movements.id = payments.id_movement
                         WHERE movements.id_financial_period = periods.id AND movements.type = 'INCOME' AND payments.method = 'WALLET')
                 OR results.expenses <> (
                        SELECT COALESCE(SUM(payments.value_paid), 0)
                          FROM financial.payments AS payments
                          JOIN financial.movements AS movements ON movements.id = payments.id_movement
                         WHERE movements.id_financial_period = periods.id AND movements.type = 'EXPENSE' AND payments.method = 'WALLET')
                 OR results.result <> results.revenues - results.expenses)
            """
        )

        assertThat(mismatches).isEmpty()
        assertThat(count("SELECT COUNT(*) FROM financial.period_results")).isEqualTo(6L)
        assertThat(count("SELECT COUNT(*) FROM financial.period_results AS results JOIN registration.financial_periods AS periods ON periods.id = results.id_financial_period WHERE periods.status <> 'CLOSED'")).isEqualTo(0L)
    }

    @Test
    fun `should leave nothing open in the closed periods`() {

        loadDemoData()

        assertThat(
            count(
                """
                SELECT COUNT(*) FROM financial.movements AS movements
                  JOIN registration.financial_periods AS periods ON periods.id = movements.id_financial_period
                 WHERE periods.status = 'CLOSED' AND movements.status = 'OPEN'
                """
            )
        ).isEqualTo(0L)

        assertThat(
            count(
                """
                SELECT COUNT(*) FROM financial.invoices AS invoices
                  JOIN registration.financial_periods AS periods ON periods.id = invoices.id_financial_period
                 WHERE periods.status = 'CLOSED' AND invoices.status = 'OPEN'
                   AND EXISTS (SELECT 1 FROM financial.card_purchases AS purchases WHERE purchases.id_invoice = invoices.id)
                """
            )
        ).isEqualTo(0L)
    }

    @Test
    fun `should keep every wallet balance equal to what its entries add up to`() {

        loadDemoData()

        val broken = dsl.fetch(
            """
            WITH ordered AS (
                SELECT id_wallet, previous_balance, resulting_balance, direction, value,
                       LAG(resulting_balance) OVER (PARTITION BY id_wallet ORDER BY id) AS before
                  FROM financial.wallet_entries
            )
            SELECT id_wallet FROM ordered
             WHERE (before IS NOT NULL AND before <> previous_balance)
                OR resulting_balance <> previous_balance + CASE direction WHEN 'CREDIT' THEN value ELSE -value END
            UNION ALL
            SELECT wallets.id FROM registration.wallets AS wallets
             WHERE wallets.current_balance <> COALESCE(
                    (SELECT entries.resulting_balance FROM financial.wallet_entries AS entries WHERE entries.id_wallet = wallets.id ORDER BY entries.id DESC LIMIT 1),
                    wallets.current_balance)
            """
        )

        assertThat(broken).isEmpty()
        assertThat(count("SELECT COUNT(*) FROM financial.wallet_entries")).isPositive()
        assertThat(count("SELECT COUNT(*) FROM registration.wallets WHERE current_balance < 0")).isEqualTo(0L)
    }

    @Test
    fun `should feed the overview, the period dashboard and the composition`() {

        loadDemoData()

        val overview = overviewService.overview(null)
        val dashboard = periodDashboardService.dashboard(null)
        val composition = compositionService.composition(null)

        assertThat(overview.periods).isNotEmpty()
        assertThat(overview.totals.revenues).isGreaterThan(BigDecimal.ZERO)
        assertThat(overview.totals.expenses).isGreaterThan(BigDecimal.ZERO)
        assertThat(overview.reserve.current).isGreaterThan(BigDecimal.ZERO)
        assertThat(dashboard.current).isTrue()
        assertThat(dashboard.budget).isNotEmpty()
        assertThat(dashboard.cards).isNotEmpty()
        assertThat(dashboard.upcoming?.items).isNotEmpty()
        assertThat(composition.costCenters).isNotEmpty()
        assertThat(composition.classifications).isNotEmpty()
        assertThat(composition.incomeSources).isNotEmpty()
        assertThat(composition.seasonality).isNotEmpty()
    }

    @Test
    fun `should load the same data twice`() {

        loadDemoData()
        val first = fingerprint()

        clearTables()
        loadDemoData()

        assertThat(fingerprint()).isEqualTo(first)
    }

    private fun count(sql: String): Long = dsl.fetchValue(sql) as Long

    private fun fingerprint(): List<Any?> = dsl.fetch(
        """
        SELECT 'period', name || starting_at || status || COALESCE(revenues_goal, 0) || COALESCE(expenses_goal, 0) FROM registration.financial_periods
        UNION ALL SELECT 'wallet', name || current_balance FROM registration.wallets
        UNION ALL SELECT 'movement', name || value::text || due_date::text || status FROM financial.movements
        UNION ALL SELECT 'invoice', cards.name || periods.name || invoices.status || invoices.closed_automatically::text
          FROM financial.invoices AS invoices
          JOIN registration.cards AS cards ON cards.id = invoices.id_card
          JOIN registration.financial_periods AS periods ON periods.id = invoices.id_financial_period
        UNION ALL SELECT 'compartment', name || balance::text FROM registration.compartments
        UNION ALL SELECT 'reconciliation', informed_balance::text || difference::text FROM financial.wallet_reconciliations
        UNION ALL SELECT 'import', file_name || status FROM financial.imports
        UNION ALL SELECT 'import-line', name || value::text || from_memory::text FROM financial.import_lines
        UNION ALL SELECT 'recurring', name || type || COALESCE(installments, 0)::text FROM financial.recurring_movements
        UNION ALL SELECT 'entry', name || direction || origin || value || resulting_balance FROM financial.wallet_entries
        UNION ALL SELECT 'purchase', name || value || purchased_on FROM financial.card_purchases
        UNION ALL SELECT 'result', revenues || '/' || expenses || '/' || result FROM financial.period_results
        ORDER BY 1, 2
        """
    ).map { it.get(1) }

    private fun clearTables() {
        ResourceDatabasePopulator(ClassPathResource("/sql/demo/clear-tables.sql")).execute(dataSource)
    }

    private fun loadDemoData() {

        val directory = Path.of("..", "sample-data").toAbsolutePath().normalize()

        val files = listOf(REGISTRATIONS, DEMO_DATA)

        files.forEach { file ->

            check(Files.exists(directory.resolve(file))) { "The file [$file] was not found in [$directory]" }

            postgres.copyFileToContainer(MountableFile.forHostPath(directory.resolve(file)), "$REMOTE_DIRECTORY/$file")
        }

        val result = postgres.execInContainer(
            "psql", "-U", postgres.username, "-d", postgres.databaseName, "-v", "ON_ERROR_STOP=1", "-1",
            *files.flatMap { listOf("-f", "$REMOTE_DIRECTORY/$it") }.toTypedArray()
        )

        check(result.exitCode == 0) { "psql failed to load the demo data: ${result.stderr}" }
    }

    private companion object {
        const val REGISTRATIONS = "registrations.sql"
        const val DEMO_DATA = "demo-data.sql"
        const val REMOTE_DIRECTORY = "/tmp"
    }
}
