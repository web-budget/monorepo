package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.PaymentSchedule
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.PAYMENT_DATE_IN_FUTURE
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatCode
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.LocalDate

class PaymentDateValidatorTest {

    private val today = LocalDate.of(2024, 2, 29)

    private val validator = PaymentDateValidator()

    @Test
    fun `should accept a payment made until the day received`() {
        assertThatCode { validator.validate(PaymentSchedule(paidOn = today, today = today)) }
            .doesNotThrowAnyException()
    }

    @Test
    fun `should refuse a payment made after the day received`() {
        assertThatThrownBy { validator.validate(PaymentSchedule(paidOn = today.plusDays(1), today = today)) }
            .isInstanceOfSatisfying(DomainException::class.java) {
                assertThat(it.error).isEqualTo(PAYMENT_DATE_IN_FUTURE)
            }
    }
}
