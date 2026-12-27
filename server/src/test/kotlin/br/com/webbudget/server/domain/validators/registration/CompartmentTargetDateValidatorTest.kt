package br.com.webbudget.server.domain.validators.registration

import br.com.webbudget.server.domain.entities.registration.Compartment
import br.com.webbudget.server.domain.entities.registration.CompartmentSchedule
import br.com.webbudget.server.domain.entities.registration.Wallet
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.COMPARTMENT_TARGET_DATE_IN_PAST
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatCode
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.LocalDate

class CompartmentTargetDateValidatorTest {

    private val today = LocalDate.of(2024, 2, 29)

    private val validator = CompartmentTargetDateValidator()

    @Test
    fun `should accept a target date from the day received on`() {
        assertThatCode { validator.validate(scheduleOf(today)) }.doesNotThrowAnyException()
    }

    @Test
    fun `should refuse a target date before the day received`() {
        assertThatThrownBy { validator.validate(scheduleOf(today.minusDays(1))) }
            .isInstanceOfSatisfying(DomainException::class.java) {
                assertThat(it.error).isEqualTo(COMPARTMENT_TARGET_DATE_IN_PAST)
            }
    }

    private fun scheduleOf(targetDate: LocalDate) = CompartmentSchedule(
        compartment = Compartment(
            name = "Viagem",
            type = Compartment.Type.GOAL,
            wallet = Wallet(name = "Carteira", type = Wallet.Type.BANK_ACCOUNT),
            targetDate = targetDate
        ),
        today = today
    )
}
