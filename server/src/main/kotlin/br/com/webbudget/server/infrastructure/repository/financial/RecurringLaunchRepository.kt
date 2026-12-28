package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.financial.tables.references.RECURRING_LAUNCHES
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class RecurringLaunchRepository(
    private val dsl: DSLContext
) {

    fun exists(recurringMovementId: Long, financialPeriodId: Long): Boolean = dsl.fetchExists(
        dsl.selectOne().from(RECURRING_LAUNCHES)
            .where(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.eq(recurringMovementId))
            .and(RECURRING_LAUNCHES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
    )

    fun existsMovedFromFinancialPeriod(financialPeriodId: Long): Boolean = dsl.fetchExists(
        dsl.selectOne().from(RECURRING_LAUNCHES)
            .join(MOVEMENTS).on(MOVEMENTS.ID.eq(RECURRING_LAUNCHES.ID_MOVEMENT))
            .where(RECURRING_LAUNCHES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
            .and(MOVEMENTS.ID_FINANCIAL_PERIOD.ne(financialPeriodId))
    )

    fun countByRecurringMovements(recurringMovementIds: Collection<Long>): Map<Long, Int> = dsl
        .select(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT, DSL.count())
        .from(RECURRING_LAUNCHES)
        .where(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT.`in`(recurringMovementIds))
        .groupBy(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT)
        .fetch()
        .associate { record -> record.value1()!! to record.value2()!! }

    fun insert(recurringMovementId: Long, financialPeriodId: Long, installment: Int, movementId: Long) {
        dsl.insertInto(RECURRING_LAUNCHES)
            .set(RECURRING_LAUNCHES.EXTERNAL_ID, UUID.randomUUID())
            .set(RECURRING_LAUNCHES.VERSION, 0)
            .set(RECURRING_LAUNCHES.CREATED_ON, LocalDateTime.now())
            .set(RECURRING_LAUNCHES.ID_RECURRING_MOVEMENT, recurringMovementId)
            .set(RECURRING_LAUNCHES.ID_FINANCIAL_PERIOD, financialPeriodId)
            .set(RECURRING_LAUNCHES.INSTALLMENT, installment)
            .set(RECURRING_LAUNCHES.ID_MOVEMENT, movementId)
            .execute()
    }
}
