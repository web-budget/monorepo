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

        val periods = dsl.fetch("SELECT status, starting_at <= current_date AND ending_at >= current_date AS is_current FROM registration.financial_periods ORDER BY starting_at")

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
            SELECT p.name
              FROM registration.financial_periods p
              JOIN financial.period_results r ON r.id_financial_period = p.id
             WHERE p.status = 'CLOSED'
               AND (r.revenues <> (SELECT COALESCE(SUM(py.value_paid), 0) FROM financial.payments py JOIN financial.movements m ON m.id = py.id_movement WHERE m.id_financial_period = p.id AND m.type = 'INCOME' AND py.method = 'WALLET')
                 OR r.expenses <> (SELECT COALESCE(SUM(py.value_paid), 0) FROM financial.payments py JOIN financial.movements m ON m.id = py.id_movement WHERE m.id_financial_period = p.id AND m.type = 'EXPENSE' AND py.method = 'WALLET')
                 OR r.result <> r.revenues - r.expenses)
            """
        )

        assertThat(mismatches).isEmpty()
        assertThat(count("SELECT COUNT(*) FROM financial.period_results")).isEqualTo(6L)
        assertThat(count("SELECT COUNT(*) FROM financial.period_results r JOIN registration.financial_periods p ON p.id = r.id_financial_period WHERE p.status <> 'CLOSED'")).isEqualTo(0L)
    }

    @Test
    fun `should leave nothing open in the closed periods`() {

        loadDemoData()

        assertThat(
            count(
                """
                SELECT COUNT(*) FROM financial.movements m JOIN registration.financial_periods p ON p.id = m.id_financial_period
                 WHERE p.status = 'CLOSED' AND m.status = 'OPEN'
                """
            )
        ).isEqualTo(0L)

        assertThat(
            count(
                """
                SELECT COUNT(*) FROM financial.invoices i JOIN registration.financial_periods p ON p.id = i.id_financial_period
                 WHERE p.status = 'CLOSED' AND i.status = 'OPEN'
                   AND EXISTS (SELECT 1 FROM financial.card_purchases cp WHERE cp.id_invoice = i.id)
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
            SELECT w.id FROM registration.wallets w
             WHERE w.current_balance <> COALESCE((SELECT e.resulting_balance FROM financial.wallet_entries e WHERE e.id_wallet = w.id ORDER BY e.id DESC LIMIT 1), w.current_balance)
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
        UNION ALL SELECT 'movement', m.name || m.value || m.due_date || m.status FROM financial.movements m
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

        listOf(REGISTRATIONS, DEMO_DATA).forEach { file ->

            check(Files.exists(directory.resolve(file))) { "The file [$file] was not found in [$directory]" }

            postgres.copyFileToContainer(MountableFile.forHostPath(directory.resolve(file)), "$REMOTE_DIRECTORY/$file")

            val result = postgres.execInContainer(
                "psql", "-U", postgres.username, "-d", postgres.databaseName,
                "-v", "ON_ERROR_STOP=1", "-1", "-f", "$REMOTE_DIRECTORY/$file"
            )

            check(result.exitCode == 0) { "psql failed to load [$file]: ${result.stderr}" }
        }
    }

    private companion object {
        const val REGISTRATIONS = "registrations.sql"
        const val DEMO_DATA = "demo-data.sql"
        const val REMOTE_DIRECTORY = "/tmp"
    }
}
