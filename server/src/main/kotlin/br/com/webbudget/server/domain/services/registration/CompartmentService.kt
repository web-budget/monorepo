package br.com.webbudget.server.domain.services.registration

import br.com.webbudget.server.domain.entities.registration.Compartment
import br.com.webbudget.server.domain.entities.registration.CompartmentSchedule
import br.com.webbudget.server.domain.exceptions.orNotFound
import br.com.webbudget.server.domain.validators.OnCreateValidation
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnUpdateValidation
import br.com.webbudget.server.domain.validators.registration.CompartmentScheduleValidator
import br.com.webbudget.server.domain.validators.registration.CompartmentValidator
import br.com.webbudget.server.infrastructure.repository.financial.WalletEntryRepository
import br.com.webbudget.server.infrastructure.repository.registration.CompartmentRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.util.UUID

@Service
@Transactional(readOnly = true)
class CompartmentService(
    private val compartmentRepository: CompartmentRepository,
    private val walletEntryRepository: WalletEntryRepository,
    @OnCreateValidation
    private val creationValidators: List<CompartmentValidator>,
    @OnUpdateValidation
    private val updateValidators: List<CompartmentValidator>,
    @OnDeleteValidation
    private val deletionValidators: List<CompartmentValidator>,
    @OnCreateValidation
    private val creationScheduleValidators: List<CompartmentScheduleValidator>,
    @OnUpdateValidation
    private val updateScheduleValidators: List<CompartmentScheduleValidator>
) {

    @Transactional
    fun create(compartment: Compartment, today: LocalDate): UUID {

        creationValidators.forEach { it.validate(compartment) }
        validateSchedule(creationScheduleValidators, compartment, today)

        return compartmentRepository.insert(compartment).externalId!!
    }

    @Transactional
    fun update(compartment: Compartment, today: LocalDate): Compartment {

        updateValidators.forEach { it.validate(compartment) }
        validateSchedule(updateScheduleValidators, compartment, today)

        return compartmentRepository.update(compartment)
    }

    @Transactional
    fun delete(compartment: Compartment) {

        walletEntryRepository.lockWallets(listOf(compartment.wallet.id!!))

        val current = compartmentRepository.findByExternalId(compartment.wallet, compartment.externalId!!)
            .orNotFound()

        deletionValidators.forEach { it.validate(current) }

        compartmentRepository.delete(current)
    }

    private fun validateSchedule(
        validators: List<CompartmentScheduleValidator>,
        compartment: Compartment,
        today: LocalDate
    ) {

        val schedule = CompartmentSchedule(compartment = compartment, today = today)

        validators.forEach { it.validate(schedule) }
    }
}
