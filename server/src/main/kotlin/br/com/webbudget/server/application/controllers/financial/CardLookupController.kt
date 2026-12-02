package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.registration.CardMapper
import br.com.webbudget.server.application.payloads.registration.CardFilter
import br.com.webbudget.server.application.payloads.registration.CardListView
import br.com.webbudget.server.application.payloads.registration.CardView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.map
import br.com.webbudget.server.infrastructure.repository.registration.CardRepository
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/cards")
class CardLookupController(
    private val cardMapper: CardMapper,
    private val cardRepository: CardRepository
) {

    @GetMapping
    fun get(filter: CardFilter, pageable: Pageable): ResponseEntity<PagedModel<CardListView>> =
        cardRepository.findAll(filter.filter, filter.status?.value, pageable)
            .map { cardMapper.mapToListView(it) }
            .let { ResponseEntity.ok(it) }

    @GetMapping("/{id}")
    fun getById(@PathVariable id: UUID): ResponseEntity<CardView> = cardRepository.findByExternalId(id)
        ?.let { cardMapper.mapToView(it) }
        ?.let { ResponseEntity.ok(it) }
        ?: throw ResourceNotFoundException()
}
