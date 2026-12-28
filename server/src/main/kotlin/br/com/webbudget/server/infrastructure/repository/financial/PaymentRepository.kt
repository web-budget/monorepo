package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.Payment
import br.com.webbudget.server.infrastructure.repository.ROWS_PER_STATEMENT
import br.com.webbudget.server.infrastructure.repository.insertRows
import br.com.webbudget.server.jooq.financial.tables.references.PAYMENTS
import org.jooq.DSLContext
import org.jooq.Field
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class PaymentRepository(
    private val dsl: DSLContext
) {

    fun insertAll(payments: List<Pair<Long, Payment>>) {

        val now = LocalDateTime.now()

        payments.chunked(ROWS_PER_STATEMENT).forEach { chunk ->

            val externalIds = chunk.associateBy { UUID.randomUUID() }
            val rows = externalIds.map { (externalId, line) -> insertionValues(line.first, line.second, externalId, now) }

            dsl.insertRows(PAYMENTS, rows)
                .returning()
                .fetch()
                .forEach { record ->
                    externalIds.getValue(record.externalId!!).second
                        .restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
                }
        }
    }

    fun deleteByMovement(movementId: Long) {
        dsl.deleteFrom(PAYMENTS)
            .where(PAYMENTS.ID_MOVEMENT.eq(movementId))
            .execute()
    }

    private fun insertionValues(movementId: Long, payment: Payment, externalId: UUID, now: LocalDateTime): Map<Field<*>, Any?> = linkedMapOf(
        PAYMENTS.EXTERNAL_ID to externalId,
        PAYMENTS.VERSION to 0.toShort(),
        PAYMENTS.CREATED_ON to now,
        PAYMENTS.METHOD to payment.method.name,
        PAYMENTS.PAID_ON to payment.paidOn,
        PAYMENTS.VALUE to payment.value,
        PAYMENTS.DISCOUNT to payment.discount,
        PAYMENTS.VALUE_PAID to payment.valuePaid,
        PAYMENTS.ID_MOVEMENT to movementId,
        PAYMENTS.ID_WALLET to payment.wallet?.id,
        PAYMENTS.ID_CARD to payment.card?.id
    )
}
