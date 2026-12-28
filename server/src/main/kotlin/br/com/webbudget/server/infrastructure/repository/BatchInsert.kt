package br.com.webbudget.server.infrastructure.repository

import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.InsertValuesStepN
import org.jooq.Record
import org.jooq.Table

const val ROWS_PER_STATEMENT = 1000

fun <R : Record> DSLContext.insertRows(table: Table<R>, rows: List<Map<Field<*>, Any?>>): InsertValuesStepN<R> {

    val insert = insertInto(table).columns(rows.first().keys.toList())

    rows.forEach { row -> insert.values(row.values.toList()) }

    return insert
}
