package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.CardPurchaseMapper
import br.com.webbudget.server.application.payloads.financial.InvoiceCountsView
import br.com.webbudget.server.application.payloads.financial.InvoiceFilter
import br.com.webbudget.server.application.payloads.financial.InvoiceView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.domain.services.financial.InvoiceService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceCriteria
import br.com.webbudget.server.infrastructure.repository.financial.InvoiceRepository
import br.com.webbudget.server.infrastructure.repository.map
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/invoices")
class InvoiceController(
    private val cardPurchaseMapper: CardPurchaseMapper,
    private val invoiceService: InvoiceService,
    private val invoiceRepository: InvoiceRepository
) {

    @GetMapping
    fun get(filter: InvoiceFilter, pageable: Pageable): ResponseEntity<PagedModel<InvoiceView>> {

        return invoiceRepository.findAll(filter.toCriteria(), pageable)
            .map { cardPurchaseMapper.mapToView(it) }
            .let { ResponseEntity.ok(it) }
    }

    @GetMapping("/counts")
    fun getCounts(filter: InvoiceFilter): ResponseEntity<InvoiceCountsView> {

        val counts = invoiceRepository.countByStatus(filter.toCriteria())

        return ResponseEntity.ok(
            InvoiceCountsView(
                open = counts[Invoice.Status.OPEN] ?: 0,
                closed = counts[Invoice.Status.CLOSED] ?: 0,
                paid = counts[Invoice.Status.PAID] ?: 0,
                total = counts.values.sum()
            )
        )
    }

    @GetMapping("/{id}")
    fun getById(@PathVariable id: UUID): ResponseEntity<InvoiceView> =
        invoiceRepository.findByExternalId(id)
            ?.let { cardPurchaseMapper.mapToView(it) }
            ?.let { ResponseEntity.ok(it) }
            ?: throw ResourceNotFoundException()

    @PatchMapping("/{id}/close")
    fun close(@PathVariable id: UUID): ResponseEntity<InvoiceView> {

        val invoice = invoiceRepository.findByExternalId(id) ?: throw ResourceNotFoundException()

        return ResponseEntity.ok(cardPurchaseMapper.mapToView(invoiceService.close(invoice)))
    }

    private fun InvoiceFilter.toCriteria() = InvoiceCriteria(card, financialPeriod, statuses)
}
