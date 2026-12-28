package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.PeriodDashboardMapper
import br.com.webbudget.server.application.payloads.financial.PeriodDashboardView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.services.financial.PeriodDashboardService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

@RestController
@RequiresRole(Role.DASHBOARDS)
@RequestMapping("/dashboards/period")
class PeriodDashboardController(
    private val periodDashboardMapper: PeriodDashboardMapper,
    private val periodDashboardService: PeriodDashboardService
) {

    @GetMapping
    fun get(@RequestParam(required = false) financialPeriod: UUID?): ResponseEntity<PeriodDashboardView> =
        ResponseEntity.ok(periodDashboardMapper.mapToView(periodDashboardService.dashboard(financialPeriod, LocalDate.now())))
}
