package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.Payment
import org.springframework.stereotype.Component

@Component
class ImportMovementSettlement(
    private val movementService: MovementService
) {

    fun settle(line: ImportLine, movement: Movement, payment: Payment) {

        line.previousValue = movement.value.takeIf { it.compareTo(line.absoluteValue) != 0 }
        line.previousEstimated = movement.estimated

        adjustValueAndPay(line, movement, payment)
    }

    fun adjustValueAndPay(line: ImportLine, movement: Movement, payment: Payment) {

        if (movement.value.compareTo(line.absoluteValue) != 0) {
            movement.value = line.absoluteValue
            movementService.update(movement)
        }

        movementService.pay(movement, payment)
    }

    fun revert(line: ImportLine, movement: Movement) {

        restore(line, movementService.undoPayment(movement))

        line.previousValue = null
        line.previousEstimated = false
    }

    private fun restore(line: ImportLine, movement: Movement) {

        if (line.previousValue == null && !line.previousEstimated) {
            return
        }

        line.previousValue?.let { movement.value = it }
        movement.estimated = line.previousEstimated
        movementService.update(movement)
    }
}
