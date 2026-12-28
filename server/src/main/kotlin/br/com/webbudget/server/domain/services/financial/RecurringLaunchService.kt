package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.LaunchRequest
import br.com.webbudget.server.domain.entities.financial.LaunchedRecurring
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.RecurringLaunch
import br.com.webbudget.server.domain.entities.financial.RecurringLaunchReport
import br.com.webbudget.server.domain.entities.financial.RecurringMovement
import br.com.webbudget.server.domain.entities.financial.SkippedRecurring
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.domain.validators.OnLaunchExtraValidation
import br.com.webbudget.server.domain.validators.OnLaunchValidation
import br.com.webbudget.server.domain.validators.financial.RecurringLaunchPeriodValidator
import br.com.webbudget.server.domain.validators.financial.RecurringLaunchValidator
import br.com.webbudget.server.infrastructure.repository.financial.RecurringLaunchRepository
import br.com.webbudget.server.infrastructure.repository.financial.RecurringMovementRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal

@Service
@Transactional(readOnly = true)
class RecurringLaunchService(
    private val movementService: MovementService,
    private val recurringMovementRepository: RecurringMovementRepository,
    private val recurringLaunchRepository: RecurringLaunchRepository,
    @OnLaunchValidation
    private val launchPeriodValidators: List<RecurringLaunchPeriodValidator>,
    @OnLaunchValidation
    private val launchValidators: List<RecurringLaunchValidator>,
    @OnLaunchExtraValidation
    private val extraLaunchPeriodValidators: List<RecurringLaunchPeriodValidator>,
    @OnLaunchExtraValidation
    private val extraLaunchValidators: List<RecurringLaunchValidator>
) {

    @Transactional
    fun launch(financialPeriod: FinancialPeriodReference, requests: List<LaunchRequest>): RecurringLaunchReport {

        launchPeriodValidators.forEach { it.validate(financialPeriod) }

        val launched = mutableListOf<LaunchedRecurring>()
        val skipped = mutableListOf<SkippedRecurring>()

        for (request in requests.distinctBy { it.recurringMovement }) {

            val recurringMovement = recurringMovementRepository.findByExternalId(request.recurringMovement)
                ?: throw ResourceNotFoundException()

            val launch = RecurringLaunch(recurringMovement, request.value)
            launchValidators.forEach { it.validate(launch) }

            launchUnlessSkipped(recurringMovement, financialPeriod, request.value, launched, skipped)
        }

        return RecurringLaunchReport(launched, skipped)
    }

    @Transactional
    fun launchAutomatically(
        financialPeriod: FinancialPeriodReference,
        recurringMovements: List<RecurringMovement>
    ): RecurringLaunchReport {

        val launched = mutableListOf<LaunchedRecurring>()
        val skipped = mutableListOf<SkippedRecurring>()

        recurringMovements.forEach { launchUnlessSkipped(it, financialPeriod, null, launched, skipped) }

        return RecurringLaunchReport(launched, skipped)
    }

    @Transactional
    fun launchExtra(
        recurringMovement: RecurringMovement,
        financialPeriod: FinancialPeriodReference,
        quantity: Int,
        value: BigDecimal?
    ): RecurringLaunchReport {

        extraLaunchPeriodValidators.forEach { it.validate(financialPeriod) }

        val launch = RecurringLaunch(recurringMovement, value, quantity)
        extraLaunchValidators.forEach { it.validate(launch) }

        val firstInstallment = recurringMovement.nextInstallment!!

        val launched = (0 until quantity).map {
            launchOne(recurringMovement, financialPeriod, value, firstInstallment + it)
        }

        return RecurringLaunchReport(launched, emptyList())
    }

    private fun launchUnlessSkipped(
        recurringMovement: RecurringMovement,
        financialPeriod: FinancialPeriodReference,
        value: BigDecimal?,
        launched: MutableList<LaunchedRecurring>,
        skipped: MutableList<SkippedRecurring>
    ) {

        val reason = skipReason(recurringMovement, financialPeriod)

        if (reason == null) {
            launched.add(launchOne(recurringMovement, financialPeriod, value))
        } else {
            skipped.add(SkippedRecurring(recurringMovement, reason))
        }
    }

    private fun launchOne(
        recurringMovement: RecurringMovement,
        financialPeriod: FinancialPeriodReference,
        value: BigDecimal?,
        installment: Int = recurringMovement.nextInstallment!!
    ): LaunchedRecurring {

        val movement = Movement(
            name = recurringMovement.movementName(installment),
            type = recurringMovement.type,
            value = value ?: recurringMovement.launchValue,
            dueDate = financialPeriod.endingAt,
            classification = recurringMovement.classification,
            costCenter = recurringMovement.costCenter,
            financialPeriod = financialPeriod,
            estimated = value == null && recurringMovement.valueKind == RecurringMovement.ValueKind.VARIABLE
        )

        movementService.create(movement)

        recurringLaunchRepository.insert(recurringMovement.id!!, financialPeriod.id, installment, movement.id!!)

        return LaunchedRecurring(recurringMovement, movement, installment)
    }

    private fun skipReason(recurringMovement: RecurringMovement, financialPeriod: FinancialPeriodReference): String? = when {
        !recurringMovement.active -> SKIPPED_INACTIVE
        recurringMovement.finished -> SKIPPED_FINISHED
        recurringLaunchRepository.exists(recurringMovement.id!!, financialPeriod.id) -> SKIPPED_ALREADY_LAUNCHED
        else -> null
    }

    companion object {
        const val SKIPPED_INACTIVE = "inactive"
        const val SKIPPED_FINISHED = "finished"
        const val SKIPPED_ALREADY_LAUNCHED = "already-launched-in-period"
    }
}
