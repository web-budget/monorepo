package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.RecurringLaunchReport
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.infrastructure.repository.financial.MovementReferenceRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringMovementRepository
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

@Component
class RecurringAutoLauncher(
    private val recurringLaunchService: RecurringLaunchService,
    private val recurringMovementRepository: RecurringMovementRepository,
    private val movementReferenceRepository: MovementReferenceRepository
) {

    @Transactional
    fun launch(financialPeriodId: Long): RecurringLaunchReport {

        val financialPeriod = movementReferenceRepository.findFinancialPeriod(financialPeriodId)
            ?: throw ResourceNotFoundException()

        return recurringLaunchService.launchAutomatically(
            financialPeriod,
            recurringMovementRepository.findAutoLaunchableRecurringMovements()
        )
    }
}
