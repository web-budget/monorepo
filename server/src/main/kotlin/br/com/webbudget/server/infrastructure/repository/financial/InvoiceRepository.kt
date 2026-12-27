package br.com.webbudget.server.infrastructure.repository.financial

import br.com.webbudget.server.domain.entities.financial.CardReference
import br.com.webbudget.server.domain.entities.financial.FinancialPeriodReference
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.InvoicePayment
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.financial.tables.references.CARD_PURCHASES
import br.com.webbudget.server.jooq.financial.tables.references.INVOICES
import br.com.webbudget.server.jooq.financial.tables.references.MOVEMENTS
import br.com.webbudget.server.jooq.registration.tables.references.CARDS
import br.com.webbudget.server.jooq.registration.tables.references.FINANCIAL_PERIODS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.Record
import org.jooq.SelectJoinStep
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.time.LocalDateTime
import java.util.UUID

@Repository
class InvoiceRepository(
    private val dsl: DSLContext
) {

    private val invoices = INVOICES.`as`("invoices")
    private val cards = CARDS.`as`("cards")
    private val financialPeriods = FINANCIAL_PERIODS.`as`("financial_periods")
    private val purchases = CARD_PURCHASES.`as`("card_purchases")
    private val payments = MOVEMENTS.`as`("invoice_payments")

    private val invoiceValue: Field<BigDecimal> = DSL.field(
        DSL.select(DSL.coalesce(DSL.sum(purchases.VALUE), BigDecimal.ZERO))
            .from(purchases)
            .where(purchases.ID_INVOICE.eq(invoices.ID))
    ).`as`("invoice_value")

    private val purchaseCount: Field<Int> = DSL.field(
        DSL.selectCount()
            .from(purchases)
            .where(purchases.ID_INVOICE.eq(invoices.ID))
    ).`as`("purchase_count")

    fun findActiveCards(): List<CardReference> {
        val activeCards = CARDS.`as`("active_cards")
        return dsl.selectFrom(activeCards)
            .where(activeCards.ACTIVE.isTrue)
            .orderBy(activeCards.ID)
            .fetch { record -> record.toCardReference() }
    }

    fun findOpenFinancialPeriodIdsWithoutInvoice(cardId: Long): List<Long> = dsl.select(FINANCIAL_PERIODS.ID)
        .from(FINANCIAL_PERIODS)
        .where(FINANCIAL_PERIODS.STATUS.eq(FinancialPeriodReference.Status.OPEN.name))
        .andNotExists(
            DSL.selectOne().from(INVOICES)
                .where(INVOICES.ID_CARD.eq(cardId))
                .and(INVOICES.ID_FINANCIAL_PERIOD.eq(FINANCIAL_PERIODS.ID))
        )
        .orderBy(FINANCIAL_PERIODS.ID)
        .fetch { record -> record.value1()!! }

    fun findByExternalId(externalId: UUID): Invoice? = selectJoined()
        .where(invoices.EXTERNAL_ID.eq(externalId))
        .fetchOne()
        ?.toInvoice()

    fun findByCardAndFinancialPeriod(cardId: Long, financialPeriodId: Long): Invoice? = selectJoined()
        .where(invoices.ID_CARD.eq(cardId))
        .and(invoices.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .fetchOne()
        ?.toInvoice()

    fun findUnpaidByWallets(walletIds: Collection<Long>): Map<Long, List<Invoice>> {

        if (walletIds.isEmpty()) {
            return emptyMap()
        }

        return selectJoined()
            .where(cards.ID_WALLET.`in`(walletIds))
            .and(invoices.STATUS.`in`(Invoice.Status.OPEN.name, Invoice.Status.CLOSED.name))
            .orderBy(invoices.ID)
            .fetch()
            .groupBy({ record -> record.get(cards.ID_WALLET)!! }, { record -> record.toInvoice() })
    }

    fun findAll(criteria: InvoiceCriteria, pageable: Pageable): PagedModel<Invoice> {

        val condition = criteria.toCondition()

        val sortable = mapOf(
            "name" to cards.NAME,
            "status" to invoices.STATUS,
            "value" to invoiceValue,
            "period" to financialPeriods.STARTING_AT,
            "createdOn" to invoices.CREATED_ON
        )

        val content = selectJoined()
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, invoices.CREATED_ON, invoices.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch()
            .map { record -> record.toInvoice() }

        val total = dsl.fetchCount(dsl.selectOne().from(invoices).joinReferences().where(condition))

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByStatus(criteria: InvoiceCriteria): Map<Invoice.Status, Int> = dsl
        .select(invoices.STATUS, DSL.count())
        .from(invoices)
        .joinReferences()
        .where(criteria.copy(statuses = null).toCondition())
        .groupBy(invoices.STATUS)
        .fetch()
        .associate { record -> Invoice.Status.valueOf(record.value1()!!) to record.value2()!! }

    private fun InvoiceCriteria.toCondition(): Condition = DSL.and(
        listOfNotNull(
            card?.let { cards.EXTERNAL_ID.eq(it) },
            financialPeriod?.let { financialPeriods.EXTERNAL_ID.eq(it) },
            statuses?.takeIf { it.isNotEmpty() }
                ?.let { statuses -> invoices.STATUS.`in`(statuses.map(Invoice.Status::name)) }
        )
    )

    fun insertAll(cardsAndFinancialPeriods: List<Pair<Long, Long>>, status: Invoice.Status) {

        if (cardsAndFinancialPeriods.isEmpty()) {
            return
        }

        val createdOn = LocalDateTime.now()

        cardsAndFinancialPeriods.fold(
            dsl.insertInto(
                INVOICES,
                INVOICES.EXTERNAL_ID,
                INVOICES.VERSION,
                INVOICES.CREATED_ON,
                INVOICES.STATUS,
                INVOICES.ID_CARD,
                INVOICES.ID_FINANCIAL_PERIOD
            )
        ) { insert, (cardId, financialPeriodId) ->
            insert.values(UUID.randomUUID(), 0, createdOn, status.name, cardId, financialPeriodId)
        }.execute()
    }

    fun updateStatus(invoiceId: Long, from: Invoice.Status, to: Invoice.Status) {
        val updated = dsl.update(INVOICES)
            .set(INVOICES.STATUS, to.name)
            .set(INVOICES.VERSION, INVOICES.VERSION.plus(1))
            .set(INVOICES.LAST_UPDATE, LocalDateTime.now())
            .where(INVOICES.ID.eq(invoiceId))
            .and(INVOICES.STATUS.eq(from.name))
            .execute()

        if (updated == 0) {
            throw concurrentUpdate()
        }
    }

    fun deleteEmptyOpenByCard(cardId: Long) {
        dsl.deleteFrom(INVOICES)
            .where(INVOICES.ID_CARD.eq(cardId))
            .and(INVOICES.STATUS.eq(Invoice.Status.OPEN.name))
            .and(
                INVOICES.ID_FINANCIAL_PERIOD.`in`(
                    dsl.select(FINANCIAL_PERIODS.ID)
                        .from(FINANCIAL_PERIODS)
                        .where(FINANCIAL_PERIODS.STATUS.eq(FinancialPeriodReference.Status.OPEN.name))
                )
            )
            .and(
                DSL.notExists(
                    dsl.selectOne().from(CARD_PURCHASES).where(CARD_PURCHASES.ID_INVOICE.eq(INVOICES.ID))
                )
            )
            .execute()
    }

    fun deleteByFinancialPeriod(financialPeriodId: Long) {
        dsl.deleteFrom(INVOICES)
            .where(INVOICES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
            .execute()
    }

    fun findByFinancialPeriod(financialPeriodId: Long): List<Invoice> = selectJoined()
        .where(invoices.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .orderBy(cards.NAME, invoices.ID)
        .fetch { record -> record.toInvoice() }

    fun existsOpenWithPurchases(financialPeriodId: Long): Boolean = dsl.fetchExists(
        dsl.selectOne().from(INVOICES)
            .where(INVOICES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
            .and(INVOICES.STATUS.eq(Invoice.Status.OPEN.name))
            .and(DSL.exists(hasPurchases()))
    )

    fun closeEmptyAutomatically(financialPeriodId: Long): Int = dsl.update(INVOICES)
        .set(INVOICES.STATUS, Invoice.Status.PAID.name)
        .set(INVOICES.CLOSED_AUTOMATICALLY, true)
        .set(INVOICES.VERSION, INVOICES.VERSION.plus(1))
        .set(INVOICES.LAST_UPDATE, LocalDateTime.now())
        .where(INVOICES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .and(INVOICES.STATUS.eq(Invoice.Status.OPEN.name))
        .and(DSL.notExists(hasPurchases()))
        .execute()

    fun reopenClosedAutomatically(financialPeriodId: Long): Int = dsl.update(INVOICES)
        .set(INVOICES.STATUS, Invoice.Status.OPEN.name)
        .set(INVOICES.CLOSED_AUTOMATICALLY, false)
        .set(INVOICES.VERSION, INVOICES.VERSION.plus(1))
        .set(INVOICES.LAST_UPDATE, LocalDateTime.now())
        .where(INVOICES.ID_FINANCIAL_PERIOD.eq(financialPeriodId))
        .and(INVOICES.CLOSED_AUTOMATICALLY.isTrue)
        .execute()

    private fun hasPurchases() = DSL.selectOne()
        .from(CARD_PURCHASES)
        .where(CARD_PURCHASES.ID_INVOICE.eq(INVOICES.ID))

    private fun selectJoined() = dsl
        .select(
            *invoices.fields(),
            *cards.fields(),
            *financialPeriods.fields(),
            *payments.fields(),
            invoiceValue,
            purchaseCount
        )
        .from(invoices)
        .joinReferences()
        .leftJoin(payments).on(payments.ID_INVOICE.eq(invoices.ID))

    private fun <R : Record> SelectJoinStep<R>.joinReferences(): SelectJoinStep<R> = this
        .join(cards).on(cards.ID.eq(invoices.ID_CARD))
        .join(financialPeriods).on(financialPeriods.ID.eq(invoices.ID_FINANCIAL_PERIOD))

    private fun Record.toInvoicePayment(): InvoicePayment? {

        val paymentRecord = into(payments)

        return paymentRecord.externalId?.let {
            InvoicePayment(it, paymentRecord.name!!, paymentRecord.value!!, paymentRecord.dueDate!!)
        }
    }

    private fun Record.toInvoice(): Invoice {

        val invoiceRecord = into(invoices)

        return Invoice(
            card = into(cards).toCardReference(),
            financialPeriod = into(financialPeriods).toFinancialPeriodReference(),
            status = Invoice.Status.valueOf(invoiceRecord.status!!),
            value = get(invoiceValue),
            purchaseCount = get(purchaseCount),
            payment = toInvoicePayment()
        ).also { invoice ->
            invoice.restore(
                invoiceRecord.id,
                invoiceRecord.externalId,
                invoiceRecord.version,
                invoiceRecord.createdOn,
                invoiceRecord.lastUpdate
            )
        }
    }
}

data class InvoiceCriteria(
    val card: UUID? = null,
    val financialPeriod: UUID? = null,
    val statuses: List<Invoice.Status>? = null
)
