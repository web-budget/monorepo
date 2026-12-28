package br.com.webbudget.server.infrastructure.demo

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.domain.services.financial.CompositionService
import br.com.webbudget.server.domain.services.financial.OverviewService
import br.com.webbudget.server.domain.services.financial.PeriodDashboardService
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator
import org.testcontainers.containers.Container.ExecResult
import org.testcontainers.images.builder.Transferable
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.MountableFile
import java.math.BigDecimal
import java.nio.file.Files
import java.nio.file.Path
import java.time.LocalDate
import javax.sql.DataSource

class DemoDataTest : BaseContextTest() {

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

    @AfterEach
    fun clearAfter() = clearTables()

    @Test
    fun `should load eight periods with the six before the current one closed`() {

        resetDemoData()

        val periods = dsl.fetch(
            """
            SELECT status,
                   starting_at <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
                       AND ending_at >= (now() AT TIME ZONE 'America/Sao_Paulo')::date AS is_current
              FROM registration.financial_periods
             ORDER BY starting_at
            """
        )

        assertThat(periods).hasSize(8)
        assertThat(periods.map { it.get("status", String::class.java) }).containsExactly(
            "CLOSED", "CLOSED", "CLOSED", "CLOSED", "CLOSED", "CLOSED", "OPEN", "OPEN"
        )
        assertThat(periods.map { it.get("is_current", Boolean::class.java) }.indexOf(true)).isEqualTo(6)
    }

    @Test
    fun `should store in the period results the sum paid from wallets by type`() {

        resetDemoData()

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
        assertThat(
            count(
                """
                SELECT COUNT(*) FROM financial.period_results AS results
                  JOIN registration.financial_periods AS periods ON periods.id = results.id_financial_period
                 WHERE periods.status <> 'CLOSED'
                """
            )
        ).isEqualTo(0L)
    }

    @Test
    fun `should leave nothing open in the closed periods`() {

        resetDemoData()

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

        resetDemoData()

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

        resetDemoData()

        val overview = overviewService.overview(null)
        val dashboard = periodDashboardService.dashboard(null, LocalDate.now())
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
    fun `should explain the whole difference of the overview with initial balances and adjustments`() {

        resetDemoData()

        val reliability = overviewService.overview(null).reliability

        assertThat(reliability.residue).isEqualByComparingTo(BigDecimal.ZERO)
        assertThat(reliability.walletCount).isEqualTo(5)
        assertThat(reliability.initialBalances.count).isEqualTo(5)
        assertThat(reliability.initialBalances.total).isEqualByComparingTo("29850.00")
        assertThat(reliability.adjustments.count).isEqualTo(6)
        assertThat(reliability.adjustmentsTotal).isEqualByComparingTo("-55.40")
    }

    @Test
    fun `should record one reconciliation for every adjustment entry`() {

        resetDemoData()

        val mismatches = dsl.fetch(
            """
            SELECT entries.id
              FROM financial.wallet_entries AS entries
              LEFT JOIN financial.wallet_reconciliations AS reconciliations
                ON reconciliations.id_wallet_entry = entries.id
             WHERE entries.origin = 'ADJUSTMENT'
             GROUP BY entries.id
            HAVING COUNT(reconciliations.id) <> 1
                OR BOOL_OR(
                       reconciliations.id_wallet <> entries.id_wallet
                       OR reconciliations.wallet_balance <> entries.previous_balance
                       OR reconciliations.informed_balance <> entries.resulting_balance
                   )
            """
        )

        assertThat(mismatches).isEmpty()
        assertThat(count("SELECT COUNT(*) FROM financial.wallet_reconciliations")).isEqualTo(11L)
    }

    @Test
    fun `should reset to the same data every time`() {

        resetDemoData()
        val first = fingerprint()

        resetDemoData()

        assertThat(fingerprint()).isEqualTo(first)
    }

    @Test
    fun `should bring the instance back to the demo state`() {

        resetDemoData()
        val demo = fingerprint()

        createLoginUser("visitor-demo@webbudget.com.br", TEST_PASSWORD, "FINANCIAL")
        dsl.execute(
            """
            INSERT INTO administration.trusted_devices (external_id, version, created_on, id_user, token_hash, label, last_used_on, expires_on)
            SELECT gen_random_uuid(), 0, now(), users.id, repeat('a', 64), 'Visitor browser', now(), now() + interval '30 days'
              FROM administration.users AS users WHERE users.email = 'admin@webbudget.com.br'
            """
        )
        dsl.execute(
            """
            INSERT INTO administration.account_activation_attempt (external_id, version, created_on, token, valid_until, id_user)
            SELECT gen_random_uuid(), 0, now(), gen_random_uuid(), now() + interval '5 days', users.id
              FROM administration.users AS users WHERE users.email = 'visitor-demo@webbudget.com.br'
            """
        )
        dsl.execute("UPDATE administration.mail_settings SET enabled = TRUE, host = 'smtp.visitor.test', port = 25 WHERE id = 1")
        dsl.execute("INSERT INTO administration.instance_settings (id, reserve_months, last_update) VALUES (1, 12, now())")
        dsl.execute(
            """
            DELETE FROM administration.grants
             WHERE id_user = (SELECT id FROM administration.users WHERE email = 'admin@webbudget.com.br')
               AND id_role = (SELECT MIN(id) FROM administration.roles)
            """
        )
        dsl.execute("UPDATE administration.users SET name = 'Visitor', status = 'BLOCKED' WHERE email = 'admin@webbudget.com.br'")
        dsl.execute("UPDATE registration.wallets SET name = 'Visitor wallet'")

        resetDemoData()

        assertThat(count("SELECT COUNT(*) FROM administration.users WHERE email <> 'admin@webbudget.com.br'")).isEqualTo(0L)
        assertThat(count("SELECT COUNT(*) FROM administration.trusted_devices")).isEqualTo(0L)
        assertThat(count("SELECT COUNT(*) FROM administration.account_activation_attempt")).isEqualTo(0L)
        assertThat(count("SELECT COUNT(*) FROM administration.instance_settings")).isEqualTo(0L)
        assertThat(count("SELECT COUNT(*) FROM administration.grants")).isEqualTo(count("SELECT COUNT(*) FROM administration.roles"))
        assertThat(dsl.fetchValue("SELECT status FROM administration.users WHERE email = 'admin@webbudget.com.br'")).isEqualTo("APPROVED")
        assertThat(count("SELECT COUNT(*) FROM administration.mail_settings WHERE enabled = FALSE AND host IS NULL")).isEqualTo(1L)
        assertThat(dsl.fetchValue("SELECT name FROM administration.users WHERE email = 'admin@webbudget.com.br'")).isEqualTo("Administrador")
        assertThat(fingerprint()).isEqualTo(demo)
    }

    @Test
    fun `should keep the instance as it was when the reset fails halfway`() {

        resetDemoData()
        createLoginUser("visitor-demo@webbudget.com.br", TEST_PASSWORD, "FINANCIAL")
        val before = fingerprint()

        val result = runReset(BROKEN_DIRECTORY) { directory ->
            postgres.copyFileToContainer(Transferable.of("SELECT 1 / 0;"), "$directory/$DEMO_DATA")
        }

        assertThat(result.exitCode).isNotEqualTo(0)
        assertThat(fingerprint()).isEqualTo(before)
        assertThat(count("SELECT COUNT(*) FROM administration.users WHERE email = 'visitor-demo@webbudget.com.br'")).isEqualTo(1L)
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

    private fun resetDemoData() {

        val result = runReset(REMOTE_DIRECTORY) { directory ->
            postgres.copyFileToContainer(MountableFile.forHostPath(sampleData().resolve(DEMO_DATA)), "$directory/$DEMO_DATA")
        }

        check(result.exitCode == 0) { "psql failed to reset the demo data: ${result.stderr}" }
    }

    private fun runReset(directory: String, copyDemoData: (String) -> Unit): ExecResult {

        listOf(RESET, REGISTRATIONS).forEach { file ->
            postgres.copyFileToContainer(MountableFile.forHostPath(sampleData().resolve(file)), "$directory/$file")
        }

        copyDemoData(directory)

        return postgres.execInContainer(
            "psql", "-U", postgres.username, "-d", postgres.databaseName, "-v", "ON_ERROR_STOP=1", "-f", "$directory/$RESET"
        )
    }

    private fun sampleData(): Path = Path.of("..", "sample-data").toAbsolutePath().normalize()
        .also { check(Files.exists(it.resolve(RESET))) { "The file [$RESET] was not found in [$it]" } }

    private companion object {
        const val RESET = "reset-demo-data.sql"
        const val REGISTRATIONS = "registrations.sql"
        const val DEMO_DATA = "demo-data.sql"
        const val REMOTE_DIRECTORY = "/tmp/demo"
        const val BROKEN_DIRECTORY = "/tmp/demo-broken"
    }
}
