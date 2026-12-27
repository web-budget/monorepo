package br.com.webbudget.server.infrastructure.repository

import br.com.webbudget.server.BaseContextTest
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

class FinancialSchemaTest : BaseContextTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should leave no table of the previous financial model behind`() {

        val tables = dsl.fetch(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'financial'"
        ).map { it.get(0, String::class.java) }

        assertThat(tables).doesNotContain(
            "period_movements",
            "transferences",
            "wallet_balances",
            "credit_card_invoices"
        )
    }

    @Test
    fun `should have replaced the payments table by the one of the new model`() {

        val columns = dsl.fetch(
            "SELECT column_name FROM information_schema.columns WHERE table_schema = 'financial' AND table_name = 'payments'"
        ).map { it.get(0, String::class.java) }

        assertThat(columns).contains("id_movement", "value_paid", "paid_on").doesNotContain("paid_at")
    }

    @Test
    fun `should keep only the open and closed statuses on financial periods`() {

        val definition = dsl.fetchValue(
            "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_financial_periods_on_status'"
        ) as String

        assertThat(definition).contains("OPEN").contains("CLOSED").doesNotContain("ACCOUNTED")
    }

    @Test
    fun `should index the statement by wallet and date and the foreign keys used to filter entries`() {

        val indexes = dsl.fetch(
            "SELECT indexname FROM pg_indexes WHERE schemaname = 'financial'"
        ).map { it.get(0, String::class.java) }

        assertThat(indexes)
            .contains(
                "ix_wallet_entries_on_wallet_and_created_on",
                "ix_movements_on_classification",
                "ix_movements_on_cost_center",
                "ix_card_purchases_on_classification",
                "ix_card_purchases_on_cost_center",
                "ix_movements_on_status"
            )
            .doesNotContain("ix_wallet_entries_on_wallet")

        val definition = dsl.fetchValue(
            "SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_wallet_entries_on_wallet_and_created_on'"
        ) as String

        assertThat(definition).endsWith("(id_wallet, created_on, id)")
    }
}
