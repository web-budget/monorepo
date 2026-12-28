package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.MovementMapper
import br.com.webbudget.server.application.payloads.financial.BatchPaymentForm
import br.com.webbudget.server.application.payloads.financial.MovementCountsView
import br.com.webbudget.server.application.payloads.financial.MovementCreateForm
import br.com.webbudget.server.application.payloads.financial.MovementFilter
import br.com.webbudget.server.application.payloads.financial.MovementListView
import br.com.webbudget.server.application.payloads.financial.MovementMoveForm
import br.com.webbudget.server.application.payloads.financial.MovementUpdateForm
import br.com.webbudget.server.application.payloads.financial.MovementValueForm
import br.com.webbudget.server.application.payloads.financial.MovementView
import br.com.webbudget.server.application.payloads.financial.PaymentForm
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.domain.services.financial.MovementService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.financial.MovementCriteria
import br.com.webbudget.server.infrastructure.repository.financial.MovementRepository
import br.com.webbudget.server.infrastructure.repository.map
import jakarta.validation.Valid
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.support.ServletUriComponentsBuilder
import java.time.LocalDate
import java.util.UUID

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/movements")
class MovementController(
    private val movementMapper: MovementMapper,
    private val movementService: MovementService,
    private val movementRepository: MovementRepository
) {

    @GetMapping
    fun get(filter: MovementFilter, pageable: Pageable): ResponseEntity<PagedModel<MovementListView>> {

        return movementRepository.findAll(filter.toCriteria(), LocalDate.now(), pageable)
            .map { movementMapper.mapToListView(it) }
            .let { ResponseEntity.ok(it) }
    }

    @GetMapping("/counts")
    fun getCounts(filter: MovementFilter): ResponseEntity<MovementCountsView> {

        val counts = movementRepository.countByStatus(filter.toCriteria(), LocalDate.now())

        return ResponseEntity.ok(
            MovementCountsView(
                open = counts[Movement.Status.OPEN] ?: 0,
                paid = counts[Movement.Status.PAID] ?: 0,
                total = counts.values.sum()
            )
        )
    }

    @GetMapping("/{id}")
    fun getById(@PathVariable id: UUID): ResponseEntity<MovementView> =
        ResponseEntity.ok(movementMapper.mapToView(findMovement(id)))

    @PostMapping
    fun create(@RequestBody @Valid form: MovementCreateForm): ResponseEntity<Void> {

        val created = movementService.create(
            movementMapper.mapToDomain(form),
            form.payment?.let { movementMapper.mapToDomain(it) }
        )

        val location = ServletUriComponentsBuilder.fromCurrentRequest()
            .path("/{id}")
            .buildAndExpand(created)
            .toUri()

        return ResponseEntity.created(location).build()
    }

    @PutMapping("/{id}")
    fun update(
        @PathVariable id: UUID,
        @RequestBody @Valid form: MovementUpdateForm
    ): ResponseEntity<MovementView> {

        val target = movementMapper.mapToTarget(form)
        val movement = movementMapper.mapToDomain(form, findMovement(id))

        return ResponseEntity.ok(movementMapper.mapToView(movementService.update(movement, target)))
    }

    @PatchMapping("/{id}/value")
    fun informValue(@PathVariable id: UUID, @RequestBody @Valid form: MovementValueForm): ResponseEntity<MovementView> {

        val informed = movementService.informValue(findMovement(id), form.value!!)

        return ResponseEntity.ok(movementMapper.mapToView(informed))
    }

    @DeleteMapping("/{id}")
    fun delete(@PathVariable id: UUID): ResponseEntity<Void> {

        movementService.delete(findMovement(id))

        return ResponseEntity.ok().build()
    }

    @PatchMapping("/{id}/pay")
    fun pay(@PathVariable id: UUID, @RequestBody @Valid form: PaymentForm): ResponseEntity<MovementView> {

        val paid = movementService.pay(findMovement(id), movementMapper.mapToDomain(form))

        return ResponseEntity.ok(movementMapper.mapToView(paid))
    }

    @PatchMapping("/pay")
    fun payAll(@RequestBody @Valid form: BatchPaymentForm): ResponseEntity<List<MovementView>> {

        val movements = findMovements(form.movements!!.map { it.id!! })

        val paid = movementService.payAll(movements.zip(movementMapper.mapToPayments(form)))

        return ResponseEntity.ok(paid.map { movementMapper.mapToView(it) })
    }

    @PatchMapping("/{id}/move")
    fun move(
        @PathVariable id: UUID,
        @RequestBody(required = false) form: MovementMoveForm?
    ): ResponseEntity<MovementView> {

        val movement = findMovement(id)

        val moved = movementService.move(movement, movementMapper.mapToTarget(form, movement))

        return ResponseEntity.ok(movementMapper.mapToView(moved))
    }

    @PatchMapping("/{id}/undo-payment")
    fun undoPayment(@PathVariable id: UUID): ResponseEntity<MovementView> {

        val reopened = movementService.undoPayment(findMovement(id))

        return ResponseEntity.ok(movementMapper.mapToView(reopened))
    }

    private fun MovementFilter.toCriteria() = MovementCriteria(
        text = this.filter,
        type = type,
        statuses = statuses,
        overdue = overdue,
        classification = classification,
        costCenter = costCenter,
        financialPeriods = financialPeriods,
        dueFrom = dueFrom,
        dueTo = dueTo,
        invoicePayments = invoicePayments
    )

    private fun findMovement(id: UUID) = movementRepository.findByExternalId(id)
        ?: throw ResourceNotFoundException()

    private fun findMovements(ids: List<UUID>): List<Movement> {

        val movements = movementRepository.findByExternalIds(ids).associateBy { it.externalId }

        return ids.map { movements[it] ?: throw ResourceNotFoundException() }
    }
}
