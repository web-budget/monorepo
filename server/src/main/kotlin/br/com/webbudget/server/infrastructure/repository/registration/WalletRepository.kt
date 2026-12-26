package br.com.webbudget.server.infrastructure.repository.registration

import br.com.webbudget.server.domain.entities.registration.LastReconciliation
import br.com.webbudget.server.domain.entities.registration.Wallet
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.excluding
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.infrastructure.repository.withoutAccentsAndCase
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_ENTRIES
import br.com.webbudget.server.jooq.financial.tables.references.WALLET_RECONCILIATIONS
import br.com.webbudget.server.jooq.registration.tables.WalletTotals
import br.com.webbudget.server.jooq.registration.tables.Wallets
import br.com.webbudget.server.jooq.registration.tables.references.WALLETS
import br.com.webbudget.server.jooq.registration.tables.references.WALLET_TOTALS
import org.jooq.Condition
import org.jooq.DSLContext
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
class WalletRepository(
    private val dsl: DSLContext
) {

    fun findByExternalId(externalId: UUID): Wallet? {
        val wallets = WALLETS.`as`("wallets")
        val totals = WALLET_TOTALS.`as`("wallet_totals")
        return dsl.select(wallets.asterisk(), totals.COMPARTMENTS_BALANCE, totals.COMPARTMENT_COUNT)
            .from(wallets)
            .leftJoin(totals).on(totals.ID_WALLET.eq(wallets.ID))
            .where(wallets.EXTERNAL_ID.eq(externalId))
            .fetchOne { record ->
                record.into(wallets).toWallet().also { wallet ->
                    wallet.compartmentsBalance = record.get(totals.COMPARTMENTS_BALANCE) ?: BigDecimal.ZERO
                    wallet.compartmentCount = record.get(totals.COMPARTMENT_COUNT)?.toInt() ?: 0
                }
            }
            ?.also { wallet ->
                wallet.lastEntryOn = findLastEntryOn(wallet.id)
                wallet.lastReconciliation = findLastReconciliation(wallet.id)
            }
    }

    private fun findLastReconciliation(walletId: Long?): LastReconciliation? {

        val reconciliations = WALLET_RECONCILIATIONS.`as`("wallet_reconciliations")

        return dsl.select(reconciliations.EXTERNAL_ID, reconciliations.CREATED_ON, reconciliations.DIFFERENCE)
            .from(reconciliations)
            .where(reconciliations.ID_WALLET.eq(walletId))
            .orderBy(reconciliations.CREATED_ON.desc(), reconciliations.ID.desc())
            .limit(1)
            .fetchOne { record ->
                LastReconciliation(
                    externalId = record.get(reconciliations.EXTERNAL_ID)!!,
                    createdOn = record.get(reconciliations.CREATED_ON)!!,
                    difference = record.get(reconciliations.DIFFERENCE)!!
                )
            }
    }

    private fun findLastEntryOn(walletId: Long?): LocalDateTime? = dsl
        .select(DSL.max(WALLET_ENTRIES.CREATED_ON))
        .from(WALLET_ENTRIES)
        .where(WALLET_ENTRIES.ID_WALLET.eq(walletId))
        .fetchSingle()
        .value1()

    fun findAll(filter: String?, active: Boolean?, pageable: Pageable): PagedModel<Wallet> {

        val wallets = WALLETS.`as`("wallets")
        val totals = WALLET_TOTALS.`as`("wallet_totals")
        val condition = filterCondition(wallets, filter, active)

        val sortable = mapOf(
            "name" to wallets.NAME,
            "type" to wallets.TYPE,
            "currentBalance" to wallets.CURRENT_BALANCE,
            "totalBalance" to totals.TOTAL_BALANCE,
            "active" to wallets.ACTIVE,
            "description" to wallets.DESCRIPTION,
            "bank" to wallets.BANK,
            "agency" to wallets.AGENCY,
            "number" to wallets.NUMBER,
            "createdOn" to wallets.CREATED_ON
        )

        val content = selectWithBalances(wallets, totals)
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, wallets.CREATED_ON, wallets.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch { record -> record.toWalletWithBalances(wallets, totals) }
            .also { loadLastReconciliations(it) }

        val total = dsl.fetchCount(wallets, condition)

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun findAllWithBalances(): List<Wallet> {

        val wallets = WALLETS.`as`("wallets")
        val totals = WALLET_TOTALS.`as`("wallet_totals")

        return selectWithBalances(wallets, totals)
            .orderBy(wallets.NAME.withoutAccentsAndCase().asc(), wallets.ID.desc())
            .fetch { record -> record.toWalletWithBalances(wallets, totals) }
            .also { loadLastReconciliations(it) }
    }

    fun findAllForRegistration(filter: String?, active: Boolean?, pageable: Pageable): PagedModel<Wallet> {

        val wallets = WALLETS.`as`("wallets")
        val condition = filterCondition(wallets, filter, active)

        val sortable = mapOf(
            "name" to wallets.NAME,
            "type" to wallets.TYPE,
            "active" to wallets.ACTIVE,
            "description" to wallets.DESCRIPTION,
            "bank" to wallets.BANK,
            "agency" to wallets.AGENCY,
            "number" to wallets.NUMBER,
            "createdOn" to wallets.CREATED_ON
        )

        val content = dsl.selectFrom(wallets)
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, wallets.CREATED_ON, wallets.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch { record -> record.toWallet() }

        val total = dsl.fetchCount(wallets, condition)

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByActive(filter: String?): Map<Boolean, Int> {

        val wallets = WALLETS.`as`("wallets")

        return dsl.select(wallets.ACTIVE, DSL.count())
            .from(wallets)
            .where(filterCondition(wallets, filter, null))
            .groupBy(wallets.ACTIVE)
            .fetch()
            .associate { record -> record.value1()!! to record.value2()!! }
    }

    private fun filterCondition(wallets: Wallets, filter: String?, active: Boolean?): Condition {

        val textCondition = filter?.let { text ->
            DSL.or(
                wallets.NAME.containsIgnoringAccents(text),
                wallets.BANK.containsIgnoringAccents(text),
                wallets.AGENCY.containsIgnoringAccents(text),
                wallets.NUMBER.containsIgnoringAccents(text)
            )
        }

        return DSL.and(listOfNotNull(active?.let { wallets.ACTIVE.eq(it) }, textCondition))
    }

    private fun selectWithBalances(wallets: Wallets, totals: WalletTotals): SelectJoinStep<Record> {

        val entries = WALLET_ENTRIES.`as`("wallet_entries")
        val lastEntryOn = DSL.field(
            dsl.select(DSL.max(entries.CREATED_ON))
                .from(entries)
                .where(entries.ID_WALLET.eq(wallets.ID))
        ).`as`(LAST_ENTRY_ON)

        return dsl.select(wallets.asterisk(), lastEntryOn, totals.COMPARTMENTS_BALANCE, totals.COMPARTMENT_COUNT)
            .from(wallets)
            .leftJoin(totals).on(totals.ID_WALLET.eq(wallets.ID))
    }

    private fun Record.toWalletWithBalances(wallets: Wallets, totals: WalletTotals): Wallet =
        into(wallets).toWallet().also { wallet ->
            wallet.lastEntryOn = get(LAST_ENTRY_ON, LocalDateTime::class.java)
            wallet.compartmentsBalance = get(totals.COMPARTMENTS_BALANCE) ?: BigDecimal.ZERO
            wallet.compartmentCount = get(totals.COMPARTMENT_COUNT)?.toInt() ?: 0
        }

    private fun loadLastReconciliations(wallets: List<Wallet>) {

        if (wallets.isEmpty()) {
            return
        }

        val reconciliations = WALLET_RECONCILIATIONS.`as`("wallet_reconciliations")
        val newer = WALLET_RECONCILIATIONS.`as`("newer_reconciliations")

        val lastByWallet = dsl.select(
            reconciliations.ID_WALLET,
            reconciliations.EXTERNAL_ID,
            reconciliations.CREATED_ON,
            reconciliations.DIFFERENCE
        )
            .from(reconciliations)
            .where(reconciliations.ID_WALLET.`in`(wallets.map { it.id }))
            .and(
                DSL.notExists(
                    dsl.selectOne().from(newer)
                        .where(newer.ID_WALLET.eq(reconciliations.ID_WALLET))
                        .and(
                            DSL.row(newer.CREATED_ON, newer.ID)
                                .gt(DSL.row(reconciliations.CREATED_ON, reconciliations.ID))
                        )
                )
            )
            .fetch()
            .associate { record ->
                record.get(reconciliations.ID_WALLET)!! to LastReconciliation(
                    externalId = record.get(reconciliations.EXTERNAL_ID)!!,
                    createdOn = record.get(reconciliations.CREATED_ON)!!,
                    difference = record.get(reconciliations.DIFFERENCE)!!
                )
            }

        wallets.forEach { wallet -> wallet.lastReconciliation = lastByWallet[wallet.id] }
    }

    fun existsByName(name: String, excludingExternalId: UUID? = null): Boolean = dsl.fetchExists(
        dsl.selectOne().from(WALLETS)
            .where(WALLETS.NAME.equalIgnoreCase(name))
            .and(WALLETS.EXTERNAL_ID.excluding(excludingExternalId))
    )

    fun existsByBankInfo(bank: String?, agency: String?, number: String?, excludingExternalId: UUID? = null): Boolean =
        dsl.fetchExists(
            dsl.selectOne().from(WALLETS)
                .where(WALLETS.BANK.eq(bank))
                .and(WALLETS.AGENCY.eq(agency))
                .and(WALLETS.NUMBER.eq(number))
                .and(WALLETS.EXTERNAL_ID.excluding(excludingExternalId))
        )

    fun insert(wallet: Wallet): Wallet {
        val record = dsl.insertInto(WALLETS)
            .set(WALLETS.EXTERNAL_ID, UUID.randomUUID())
            .set(WALLETS.VERSION, 0)
            .set(WALLETS.CREATED_ON, LocalDateTime.now())
            .set(WALLETS.NAME, wallet.name)
            .set(WALLETS.TYPE, wallet.type.name)
            .set(WALLETS.CURRENT_BALANCE, wallet.currentBalance)
            .set(WALLETS.ACTIVE, wallet.active)
            .set(WALLETS.DESCRIPTION, wallet.description)
            .set(WALLETS.BANK, wallet.bank)
            .set(WALLETS.AGENCY, wallet.agency)
            .set(WALLETS.NUMBER, wallet.number)
            .returning()
            .fetchSingle()

        wallet.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return wallet
    }

    fun update(wallet: Wallet): Wallet {
        val record = dsl.update(WALLETS)
            .set(WALLETS.NAME, wallet.name)
            .set(WALLETS.TYPE, wallet.type.name)
            .set(WALLETS.ACTIVE, wallet.active)
            .set(WALLETS.DESCRIPTION, wallet.description)
            .set(WALLETS.BANK, wallet.bank)
            .set(WALLETS.AGENCY, wallet.agency)
            .set(WALLETS.NUMBER, wallet.number)
            .set(WALLETS.VERSION, WALLETS.VERSION.plus(1))
            .set(WALLETS.LAST_UPDATE, LocalDateTime.now())
            .where(WALLETS.ID.eq(wallet.id))
            .and(WALLETS.VERSION.eq(wallet.version))
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        wallet.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return wallet
    }

    fun delete(wallet: Wallet) {
        dsl.deleteFrom(WALLETS)
            .where(WALLETS.ID.eq(wallet.id))
            .execute()
    }

    private companion object {
        const val LAST_ENTRY_ON = "last_entry_on"
    }
}
