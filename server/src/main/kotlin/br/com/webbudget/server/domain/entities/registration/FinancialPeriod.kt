package br.com.webbudget.server.domain.entities.registration

import br.com.webbudget.server.domain.entities.PersistentEntity
import java.math.BigDecimal
import java.time.LocalDate

class FinancialPeriod(
    var name: String,
    var startingAt: LocalDate,
    var endingAt: LocalDate,
    var status: Status = Status.OPEN,
    var expensesGoal: BigDecimal? = null,
    var revenuesGoal: BigDecimal? = null
) : PersistentEntity() {

    fun isOpen(): Boolean = status == Status.OPEN

    fun isExpired(today: LocalDate): Boolean = isOpen() && endingAt.isBefore(today)

    fun isLatest(lastStartingAt: LocalDate?): Boolean = lastStartingAt?.isAfter(endingAt) != true

    enum class Status {
        OPEN, CLOSED
    }
}
