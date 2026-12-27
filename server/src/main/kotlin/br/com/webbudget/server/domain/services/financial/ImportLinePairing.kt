package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.TreeMap
import java.util.TreeSet

internal object ImportLinePairing {

    fun pairLines(import: Import, transactions: List<OfxTransaction>): Map<Int, LinePairing> {

        if (!import.isCard) {
            return emptyMap()
        }

        val pairs = mutableMapOf<Int, LinePairing>()

        pairInternationalFees(transactions, pairs)
        pairRefunds(transactions, pairs)

        return pairs
    }

    private fun pairInternationalFees(transactions: List<OfxTransaction>, pairs: MutableMap<Int, LinePairing>) {

        val refunds = transactions.withIndex()
            .filter { it.value.kind == OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE_REFUND }
            .toMutableList()

        transactions.withIndex()
            .filter { it.value.kind == OfxTransactionKind.INTERNATIONAL_PURCHASE_FEE }
            .forEach { fee ->
                val refund = refunds.firstOrNull { sameAmount(it.value.amount, fee.value.amount) }
                if (refund != null) {
                    refunds.remove(refund)
                    pairs[fee.index] = LinePairing(ImportLine.IOF_PAIR, refund.index)
                    pairs[refund.index] = LinePairing(ImportLine.IOF_PAIR, fee.index)
                }
            }
    }

    internal fun pairRefunds(
        transactions: List<OfxTransaction>,
        pairs: MutableMap<Int, LinePairing>,
        keyOf: (OfxTransaction) -> String = { ImportNameMemory.normalize(it.name) }
    ) {

        val keys = transactions.map(keyOf)

        val byKey = mutableMapOf<Pair<BigDecimal, String>, PurchaseBucket>()
        val byAmount = mutableMapOf<BigDecimal, PurchaseBucket>()

        transactions.forEachIndexed { index, transaction ->
            if (transaction.amount.signum() < 0 && index !in pairs) {
                val amount = transaction.amount.abs().stripTrailingZeros()
                byKey.getOrPut(amount to keys[index]) { PurchaseBucket() }.add(transaction.postedOn, index)
                byAmount.getOrPut(amount) { PurchaseBucket() }.add(transaction.postedOn, index)
            }
        }

        transactions.forEachIndexed { index, refund ->

            if (refund.amount.signum() <= 0 || refund.kind == OfxTransactionKind.PAYMENT_RECEIVED || index in pairs) {
                return@forEachIndexed
            }

            val amount = refund.amount.abs().stripTrailingZeros()

            val purchase = byKey[amount to keys[index]]?.closestTo(refund.postedOn)
                ?: byAmount[amount]?.closestTo(refund.postedOn)
                ?: return@forEachIndexed

            val purchaseDate = transactions[purchase].postedOn

            byKey.getValue(amount to keys[purchase]).remove(purchaseDate, purchase)
            byAmount.getValue(amount).remove(purchaseDate, purchase)

            pairs[index] = LinePairing(ImportLine.REFUND_PAIR, purchase)
            pairs[purchase] = LinePairing(ImportLine.REFUND_PAIR, index)
        }
    }

    private class PurchaseBucket {

        private val byDate = TreeMap<LocalDate, TreeSet<Int>>()

        fun add(date: LocalDate, index: Int) {
            byDate.getOrPut(date) { TreeSet() }.add(index)
        }

        fun remove(date: LocalDate, index: Int) {

            val indexes = byDate.getValue(date)

            indexes.remove(index)

            if (indexes.isEmpty()) {
                byDate.remove(date)
            }
        }

        fun closestTo(date: LocalDate): Int? {

            val before = byDate.floorEntry(date)
            val after = byDate.ceilingEntry(date)

            return when {
                before == null && after == null -> null
                before == null -> after!!.value.first()
                after == null -> before.value.first()
                else -> {
                    val toBefore = ChronoUnit.DAYS.between(before.key, date)
                    val toAfter = ChronoUnit.DAYS.between(date, after.key)
                    when {
                        toBefore < toAfter -> before.value.first()
                        toAfter < toBefore -> after.value.first()
                        else -> minOf(before.value.first(), after.value.first())
                    }
                }
            }
        }
    }

    private fun sameAmount(first: BigDecimal, second: BigDecimal): Boolean = first.abs().compareTo(second.abs()) == 0

    internal class LinePairing(
        val reason: String,
        val otherIndex: Int
    )
}
