package br.com.webbudget.server.infrastructure.repository.registration

import br.com.webbudget.server.domain.entities.registration.Card
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.excluding
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.registration.tables.Cards
import br.com.webbudget.server.jooq.registration.tables.Wallets
import br.com.webbudget.server.jooq.registration.tables.references.CARDS
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class CardRepository(
    private val dsl: DSLContext
) {

    fun findByExternalId(externalId: UUID): Card? {

        val cards = CARDS.`as`("cards")
        val wallets = WALLETS.`as`("wallets")

        val record = dsl.select()
            .from(cards)
            .leftJoin(wallets).on(wallets.ID.eq(cards.ID_WALLET))
            .where(cards.EXTERNAL_ID.eq(externalId))
            .fetchOne() ?: return null

        val wallet = record.get(wallets.ID)?.let { record.into(wallets).toWallet() }

        return record.into(cards).toCard(wallet)
    }

    fun findAll(filter: String?, active: Boolean?, pageable: Pageable): PagedModel<Card> {

        val cards = CARDS.`as`("cards")
        val wallets = WALLETS.`as`("wallets")

        val condition = filterCondition(cards, wallets, filter, active)

        val sortable = mapOf(
            "name" to cards.NAME,
            "lastFourDigits" to cards.LAST_FOUR_DIGITS,
            "active" to cards.ACTIVE,
            "invoicePaymentDay" to cards.INVOICE_PAYMENT_DAY,
            "flag" to cards.FLAG,
            "createdOn" to cards.CREATED_ON
        )

        val content = dsl.select()
            .from(cards)
            .leftJoin(wallets).on(wallets.ID.eq(cards.ID_WALLET))
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, cards.CREATED_ON, cards.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch { record ->
                val wallet = record.get(wallets.ID)?.let { record.into(wallets).toWallet() }
                record.into(cards).toCard(wallet)
            }

        val total = dsl.fetchCount(
            dsl.selectOne().from(cards).leftJoin(wallets).on(wallets.ID.eq(cards.ID_WALLET)).where(condition)
        )

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByActive(filter: String?): Map<Boolean, Int> {

        val cards = CARDS.`as`("cards")
        val wallets = WALLETS.`as`("wallets")

        return dsl.select(cards.ACTIVE, DSL.count())
            .from(cards)
            .leftJoin(wallets).on(wallets.ID.eq(cards.ID_WALLET))
            .where(filterCondition(cards, wallets, filter, null))
            .groupBy(cards.ACTIVE)
            .fetch()
            .associate { record -> record.value1()!! to record.value2()!! }
    }

    private fun filterCondition(cards: Cards, wallets: Wallets, filter: String?, active: Boolean?): Condition {

        val textCondition = filter?.let { text ->
            DSL.or(
                cards.NAME.containsIgnoringAccents(text),
                cards.LAST_FOUR_DIGITS.containsIgnoringAccents(text),
                cards.FLAG.containsIgnoringAccents(text),
                wallets.NAME.containsIgnoringAccents(text)
            )
        }

        return DSL.and(listOfNotNull(active?.let { cards.ACTIVE.eq(it) }, textCondition))
    }

    fun existsByLastFourDigits(lastFourDigits: String, excludingExternalId: UUID? = null): Boolean = dsl.fetchExists(
        dsl.selectOne().from(CARDS)
            .where(CARDS.LAST_FOUR_DIGITS.eq(lastFourDigits))
            .and(CARDS.EXTERNAL_ID.excluding(excludingExternalId))
    )

    fun insert(card: Card): Card {
        val record = dsl.insertInto(CARDS)
            .set(CARDS.EXTERNAL_ID, UUID.randomUUID())
            .set(CARDS.VERSION, 0)
            .set(CARDS.CREATED_ON, LocalDateTime.now())
            .set(CARDS.ACTIVE, card.active)
            .set(CARDS.NAME, card.name)
            .set(CARDS.LAST_FOUR_DIGITS, card.lastFourDigits)
            .set(CARDS.INVOICE_PAYMENT_DAY, card.invoicePaymentDay)
            .set(CARDS.FLAG, card.flag)
            .set(CARDS.ID_WALLET, card.wallet?.id)
            .returning()
            .fetchSingle()

        card.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return card
    }

    fun update(card: Card): Card {
        val record = dsl.update(CARDS)
            .set(CARDS.ACTIVE, card.active)
            .set(CARDS.NAME, card.name)
            .set(CARDS.LAST_FOUR_DIGITS, card.lastFourDigits)
            .set(CARDS.INVOICE_PAYMENT_DAY, card.invoicePaymentDay)
            .set(CARDS.FLAG, card.flag)
            .set(CARDS.ID_WALLET, card.wallet?.id)
            .set(CARDS.VERSION, CARDS.VERSION.plus(1))
            .set(CARDS.LAST_UPDATE, LocalDateTime.now())
            .where(CARDS.ID.eq(card.id))
            .and(CARDS.VERSION.eq(card.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        card.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return card
    }

    fun delete(card: Card) {
        dsl.deleteFrom(CARDS)
            .where(CARDS.ID.eq(card.id))
            .execute()
    }
}
