package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.registration.ClassificationMapper
import br.com.webbudget.server.application.payloads.registration.ClassificationFilter
import br.com.webbudget.server.application.payloads.registration.ClassificationListView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.map
import br.com.webbudget.server.infrastructure.repository.registration.ClassificationRepository
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/classifications")
class ClassificationLookupController(
    private val classificationMapper: ClassificationMapper,
    private val classificationRepository: ClassificationRepository
) {

    @GetMapping
    fun get(filter: ClassificationFilter, pageable: Pageable): ResponseEntity<PagedModel<ClassificationListView>> =
        classificationRepository.findAll(filter.filter, filter.status?.value, pageable)
            .map { classificationMapper.mapToListView(it) }
            .let { ResponseEntity.ok(it) }
}
