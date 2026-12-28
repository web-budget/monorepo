package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import org.springframework.stereotype.Component
import java.time.LocalDate

@Component
class ImportMovementSettlement(
    private val movementService: MovementService
) {

    fun settle(line: ImportLine, movement: Movement, payment: Payment, today: LocalDate) {

        line.previousValue = movement.value.takeIf { movement.estimated || it.compareTo(line.absoluteValue) != 0 }
        line.previousEstimated = movement.estimated

        adjustValueAndPay(line, movement, payment, today)
    }

    fun adjustValueAndPay(line: ImportLine, movement: Movement, payment: Payment, today: LocalDate) {

        if (movement.value.compareTo(line.absoluteValue) != 0) {
            movement.value = line.absoluteValue
            movementService.update(movement)
        }

        movementService.pay(movement, payment, today)
    }

    fun revert(line: ImportLine, movement: Movement) {

        movementService.undoPaymentRestoring(movement, line.previousValue, line.previousEstimated)

        line.previousValue = null
        line.previousEstimated = false
    }
}
