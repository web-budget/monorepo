package br.com.webbudget.server.utilities

import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.jooq.DSLContext
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

fun DSLContext.insertPeriod(
    id: Long,
    name: String,
    startingAt: LocalDate,
    endingAt: LocalDate,
    status: String = "OPEN",
    externalId: UUID = UUID.randomUUID()
) {
    insertInto(FINANCIAL_PERIODS)
        .set(FINANCIAL_PERIODS.ID, id)
        .set(FINANCIAL_PERIODS.EXTERNAL_ID, externalId)
        .set(FINANCIAL_PERIODS.VERSION, 0.toShort())
        .set(FINANCIAL_PERIODS.CREATED_ON, LocalDateTime.now())
        .set(FINANCIAL_PERIODS.NAME, name)
        .set(FINANCIAL_PERIODS.STARTING_AT, startingAt)
        .set(FINANCIAL_PERIODS.ENDING_AT, endingAt)
        .set(FINANCIAL_PERIODS.STATUS, status)
        .execute()
}
