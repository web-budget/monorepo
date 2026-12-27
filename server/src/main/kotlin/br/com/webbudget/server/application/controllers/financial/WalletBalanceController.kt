package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.WalletBalanceMapper
import br.com.webbudget.server.application.payloads.financial.WalletBalanceView
import br.com.webbudget.server.application.payloads.financial.WalletBalancesView
import br.com.webbudget.server.application.payloads.registration.WalletFilter
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.domain.services.financial.WalletBalanceService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.map
import br.com.webbudget.server.infrastructure.repository.registration.WalletRepository
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/wallets")
class WalletBalanceController(
    private val walletBalanceMapper: WalletBalanceMapper,
    private val walletBalanceService: WalletBalanceService,
    private val walletRepository: WalletRepository
) {

    @GetMapping
    fun get(filter: WalletFilter, pageable: Pageable): ResponseEntity<PagedModel<WalletBalanceView>> {

        val wallets = walletRepository.findAll(filter.filter, filter.status?.value, pageable)
        val upcomingInvoices = walletBalanceService.upcomingInvoices(wallets.content, LocalDate.now())

        return ResponseEntity.ok(wallets.map { walletBalanceMapper.mapToView(it, upcomingInvoices[it.id]) })
    }

    @GetMapping("/balances")
    fun getBalances(): ResponseEntity<WalletBalancesView> =
        ResponseEntity.ok(walletBalanceMapper.mapToView(walletBalanceService.summarize(LocalDate.now())))

    @GetMapping("/{id}")
    fun getById(@PathVariable id: UUID): ResponseEntity<WalletBalanceView> {

        val wallet = walletRepository.findWithBalancesByExternalId(id)
            ?: throw ResourceNotFoundException()

        val upcomingInvoices = walletBalanceService.upcomingInvoices(listOf(wallet), LocalDate.now())

        return ResponseEntity.ok(walletBalanceMapper.mapToView(wallet, upcomingInvoices[wallet.id]))
    }
}
