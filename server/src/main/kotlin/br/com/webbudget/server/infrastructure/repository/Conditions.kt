package br.com.webbudget.server.infrastructure.repository

import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.jooq.impl.SQLDataType
import java.time.LocalDate
import java.util.UUID

/**
 * Condition that leaves out the record with the given external id, used by the uniqueness checks that run on updates.
 * Without an id (a record not saved yet) there is nothing to leave out and it matches everything.
 */
fun Field<UUID?>.excluding(externalId: UUID?): Condition = externalId?.let { ne(it) } ?: DSL.noCondition()

fun Field<LocalDate?>.inYear(year: Int?): Condition = year
    ?.let { between(LocalDate.of(it, 1, 1), LocalDate.of(it, 12, 31)) }
    ?: DSL.noCondition()

fun Field<*>.withoutAccentsAndCase(): Field<String?> = DSL.lower(unaccented(this))

fun Field<*>.containsIgnoringAccents(text: String): Condition =
    withoutAccentsAndCase().contains(DSL.lower(unaccented(DSL.value(text))))

private fun unaccented(field: Field<*>): Field<String?> = DSL.function("unaccent", SQLDataType.VARCHAR, field)
