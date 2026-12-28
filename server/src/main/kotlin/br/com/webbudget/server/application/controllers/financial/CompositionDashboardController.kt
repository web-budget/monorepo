package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.CompositionMapper
import br.com.webbudget.server.application.payloads.financial.CompositionView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.services.financial.CompositionService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequiresRole(Role.DASHBOARDS)
@RequestMapping("/dashboards/composition")
class CompositionDashboardController(
    private val compositionMapper: CompositionMapper,
    private val compositionService: CompositionService
) {

    @GetMapping
    fun get(@RequestParam(required = false) year: String?): ResponseEntity<CompositionView> {

        val cut = parseDashboardYear(year)
        val composition = compositionService.composition(cut)

        return ResponseEntity.ok(compositionMapper.mapToView(composition, cut?.toString() ?: ALL_PERIODS))
    }
}
