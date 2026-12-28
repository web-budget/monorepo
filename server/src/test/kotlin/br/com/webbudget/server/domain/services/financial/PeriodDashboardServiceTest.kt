package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.BaseContextTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.time.LocalDate
import java.util.UUID

@Sql(
    "/sql/registration/clear-tables.sql",
    "/sql/financial/create-registration-data.sql"
)
@Sql("/sql/registration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class PeriodDashboardServiceTest : BaseContextTest() {

    @Autowired
    private lateinit var periodDashboardService: PeriodDashboardService

    @Test
    fun `should take as current the open period that includes the day received`() {

        val dashboard = periodDashboardService.dashboard(null, LocalDate.of(2024, 8, 15))

        assertThat(dashboard.period.financialPeriod.externalId).isEqualTo(AUGUST)
        assertThat(dashboard.current).isTrue()
    }

    @Test
    fun `should take as current the last open period when none includes the day received`() {

        val dashboard = periodDashboardService.dashboard(null, LocalDate.of(2025, 3, 1))

        assertThat(dashboard.period.financialPeriod.externalId).isEqualTo(DECEMBER)
    }

    companion object {
        private val AUGUST = UUID.fromString("6248abb7-a8ad-4d2b-a0a4-0417b98cb008")
        private val DECEMBER = UUID.fromString("2a7b99bc-f077-4dbf-8458-87c5d0e8fd7a")
    }
}
