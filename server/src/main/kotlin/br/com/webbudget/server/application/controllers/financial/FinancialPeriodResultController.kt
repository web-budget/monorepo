package br.com.webbudget.server.application.controllers.financial

import br.com.webbudget.server.application.mappers.financial.PeriodResultMapper
import br.com.webbudget.server.application.payloads.financial.FinancialPeriodResultView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.exceptions.orNotFound
import br.com.webbudget.server.domain.services.financial.FinancialPeriodResultService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

@RestController
@RequiresRole(Role.FINANCIAL)
@RequestMapping("/financial/financial-periods")
class FinancialPeriodResultController(
    private val periodResultMapper: PeriodResultMapper,
    private val financialPeriodResultService: FinancialPeriodResultService,
    private val movementReferenceRepository: MovementReferenceRepository
) {

    @GetMapping("/{id}/result")
    fun getResult(@PathVariable id: UUID): ResponseEntity<FinancialPeriodResultView> {

        val financialPeriod = movementReferenceRepository.findFinancialPeriod(id).orNotFound()
        val result = financialPeriodResultService.resultOf(financialPeriod, LocalDate.now())

        return ResponseEntity.ok(periodResultMapper.mapToView(result))
    }
}
