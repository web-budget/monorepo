package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.registration.CostCenterMapper
import br.com.webbudget.server.application.payloads.registration.CostCenterFilter
import br.com.webbudget.server.application.payloads.registration.CostCenterListView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.map
import br.com.webbudget.server.infrastructure.repository.registration.CostCenterRepository
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/cost-centers")
class CostCenterLookupController(
    private val costCenterMapper: CostCenterMapper,
    private val costCenterRepository: CostCenterRepository
) {

    @GetMapping
    fun get(filter: CostCenterFilter, pageable: Pageable): ResponseEntity<PagedModel<CostCenterListView>> =
        costCenterRepository.findAll(filter.filter, filter.status?.value, pageable)
            .map { costCenterMapper.mapToListView(it) }
            .let { ResponseEntity.ok(it) }
}
