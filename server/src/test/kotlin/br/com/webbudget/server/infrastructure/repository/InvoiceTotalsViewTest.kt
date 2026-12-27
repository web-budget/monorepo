package br.com.webbudget.server.infrastructure.repository

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.jooq.financial.tables.references.INVOICE_TOTALS
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.tuple
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql

@Sql(
    scripts = [
        "/sql/financial/clear-tables.sql",
        "/sql/financial/create-registration-data.sql",
        "/sql/financial/create-invoices.sql",
        "/sql/financial/create-card-purchases.sql"
    ]
)
@Sql(scripts = ["/sql/financial/clear-tables.sql"], executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD)
class InvoiceTotalsViewTest : BaseContextTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should have one row per invoice with the sum and the count of its purchases`() {

        val totals = dsl.selectFrom(INVOICE_TOTALS)
            .orderBy(INVOICE_TOTALS.ID_INVOICE)
            .fetch { record -> tuple(record.idInvoice, record.total!!.toDouble(), record.purchaseCount) }

        assertThat(totals).containsExactly(
            tuple(9101L, 125.5, 2),
            tuple(9102L, 120.0, 1),
            tuple(9103L, 0.0, 0),
            tuple(9104L, 0.0, 0)
        )
    }
}
