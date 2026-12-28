package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.OverviewMapper
import br.com.webbudget.server.application.payloads.financial.OverviewView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.services.financial.OverviewService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequiresRole(Role.DASHBOARDS)
@RequestMapping("/dashboards/overview")
class OverviewDashboardController(
    private val overviewMapper: OverviewMapper,
    private val overviewService: OverviewService
) {

    @GetMapping
    fun get(@RequestParam(required = false) year: String?): ResponseEntity<OverviewView> {

        val cut = parseDashboardYear(year)
        val overview = overviewService.overview(cut)

        return ResponseEntity.ok(overviewMapper.mapToView(overview, cut?.toString() ?: ALL_PERIODS))
    }
}
