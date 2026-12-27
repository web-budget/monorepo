package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSuggestionContext
import br.com.webbudget.server.domain.entities.financial.ImportedLine
import br.com.webbudget.server.domain.entities.financial.Movement
import br.com.webbudget.server.domain.entities.financial.OfxTransaction
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.TreeMap
import java.util.TreeSet
import kotlin.math.abs

@Component
class ImportSuggester internal constructor(private val normalizer: (String) -> String) {

    @Autowired
    constructor() : this(ImportNameMemory::normalize)

    fun suggest(import: Import, transactions: List<OfxTransaction>, context: ImportSuggestionContext): List<ImportLine> {

        val state = State(import, context, NormalizedNames(normalizer))
        val pairs = pairLines(state.import, transactions)

        return transactions.mapIndexed { index, transaction ->

            val line = ImportLine(
                import = import,
                position = index + 1,
                postedOn = transaction.postedOn,
                value = transaction.amount,
                fitId = transaction.fitId,
                description = transaction.memo,
                name = transaction.name,
                installment = transaction.installment,
                installments = transaction.installments,
                kind = transaction.kind
            )

            val pair = pairs[index]?.let { it.reason to transactions[it.otherIndex].postedOn }

            suggestLine(line, state.names.of(transaction.name), pair, state)

            line.refreshDifferentValue()

            line
        }
    }

    private fun suggestLine(line: ImportLine, key: String, pair: Pair<String, LocalDate>?, state: State) {

        val rules: List<(ImportLine) -> Boolean> = if (state.import.isCard) {
            listOf(
                { current -> ignoreCardLine(current, pair) },
                { current -> linkRecurringLaunch(current, key, state) },
                { current -> linkByMemory(current, key, state) },
                { current -> linkCardEstimate(current, key, state) },
                { current -> linkEstimateByMemory(current, key, state) },
                { current -> launchRecurring(current, key, state) },
                { current -> createRecurring(current, key, state) }
            )
        } else {
            listOf(
                { current -> invoicePayment(current, state) },
                { current -> linkByMemory(current, key, state) },
                { current -> registeredTransfer(current, state) },
                { current -> linkEstimateByMemory(current, key, state) },
                { current -> transferByMemory(current, key, state) },
                { current -> compartmentByMemory(current, key, state) }
            )
        }

        val importedBefore = importedBefore(line, key, state)

        if (importedBefore != null) {
            line.action = ImportAction.IGNORE
            line.alreadyImported = true
            line.ignoreReason = ImportLine.ALREADY_IMPORTED
            line.ignoreReasonOn = importedBefore.importedOn
            return
        }

        if (rules.none { rule -> rule(line) }) {
            createWithMemory(line, key, state)
        }
    }

    private fun ignoreCardLine(line: ImportLine, pair: Pair<String, LocalDate>?): Boolean {

        val reason = when {
            line.kind == OfxTransactionKind.PAYMENT_RECEIVED -> ImportLine.PAYMENT_RECEIVED
            pair != null -> pair.first
            line.isCredit -> ImportLine.CREDIT
            else -> return false
        }

        line.action = ImportAction.IGNORE
        line.ignoreReason = reason
        line.ignoreReasonOn = pair?.second

        return true
    }

    private fun importedBefore(line: ImportLine, key: String, state: State): ImportedLine? =
        state.imported.find(line.fitId, line.value, line.description, line.postedOn, key)

    private fun linkRecurringLaunch(line: ImportLine, key: String, state: State): Boolean {

        val card = state.import.card!!

        val candidate = state.context.movements.firstOrNull { movement ->
            state.isFree(movement) &&
                movement.recurringCardId == card.id &&
                sameValue(movement, line) &&
                sameInstallment(movement, line) &&
                (line.installment != null || sameName(movement, key, state))
        } ?: return false

        link(line, candidate, state)

        return true
    }

    private fun linkByMemory(line: ImportLine, key: String, state: State): Boolean {

        val memory = linkMemory(key, state) ?: return false

        val candidate = memory.recurringId?.let { recurringId ->
            sameValueMovement(line, recurringMovements(line, recurringId, state), state)
        } ?: state.context.purchases.firstOrNull { purchase ->
            state.isFree(purchase) && sameValue(purchase, line) && sameName(purchase, key, state)
        } ?: return false

        linkWithMemory(line, candidate, memory, state)

        return true
    }

    private fun linkCardEstimate(line: ImportLine, key: String, state: State): Boolean {

        val card = state.import.card!!

        val candidate = state.context.movements.firstOrNull { movement ->
            state.isFree(movement) &&
                movement.estimated &&
                movement.recurringCardId == card.id &&
                sameInstallment(movement, line) &&
                sameName(movement, key, state)
        } ?: return false

        link(line, candidate, state)

        return true
    }

    private fun linkEstimateByMemory(line: ImportLine, key: String, state: State): Boolean {

        val memory = linkMemory(key, state) ?: return false

        val estimates = memory.recurringId?.let { recurringId ->
            recurringMovements(line, recurringId, state)
                .filter { it.estimated && (!state.import.isCard || sameInstallment(it, line)) }
        } ?: return false

        val candidate = estimateOfTheLine(line, estimates, state) ?: return false

        linkWithMemory(line, candidate, memory, state)

        return true
    }

    private fun sameValueMovement(line: ImportLine, movements: List<ImportCandidate>, state: State): ImportCandidate? {

        val periodOfTheLine = estimateOfTheLine(line, movements.filter { it.estimated }, state)?.financialPeriod?.id

        return movements.firstOrNull { movement ->
            sameValue(movement, line) &&
                (
                    !movement.estimated ||
                        if (state.import.isCard) {
                            sameInstallment(movement, line)
                        } else {
                            movement.financialPeriod!!.id == periodOfTheLine
                        }
                    )
        }
    }

    private fun estimateOfTheLine(line: ImportLine, estimates: List<ImportCandidate>, state: State): ImportCandidate? {

        if (state.import.isCard) {
            return estimates.firstOrNull()
        }

        return estimates
            .filter { it.financialPeriod!!.startingAt <= line.postedOn }
            .maxByOrNull { it.financialPeriod!!.startingAt }
    }

    private fun linkMemory(key: String, state: State): ImportNameMemory? =
        state.context.memories[key]?.takeIf { it.action == ImportAction.LINK }

    private fun recurringMovements(line: ImportLine, recurringId: Long, state: State): List<ImportCandidate> {

        val movementType = if (line.isCredit) Movement.Type.INCOME else Movement.Type.EXPENSE

        return state.context.movements.filter { movement ->
            state.isFree(movement) && movement.recurringId == recurringId && movement.movementType == movementType
        }
    }

    private fun linkWithMemory(line: ImportLine, candidate: ImportCandidate, memory: ImportNameMemory, state: State) {
        link(line, candidate, state)
        line.fromMemory = true
        memory.displayName?.let { line.name = it }
    }

    private fun launchRecurring(line: ImportLine, key: String, state: State): Boolean {

        val candidate = state.context.recurringMovements.firstOrNull { recurring ->
            state.isFree(recurring) &&
                sameValue(recurring, line) &&
                if (line.installment != null) {
                    recurring.installments == line.installments && recurring.installment == line.installment
                } else {
                    recurring.installments == null && sameName(recurring, key, state)
                }
        } ?: return false

        line.action = ImportAction.LAUNCH_RECURRING
        line.link = candidate
        state.use(candidate)

        return true
    }

    private fun createRecurring(line: ImportLine, key: String, state: State): Boolean {

        if (line.installment == null) {
            return false
        }

        line.action = ImportAction.CREATE_RECURRING
        applyMemory(line, state.context.memories[key])

        return true
    }

    private fun invoicePayment(line: ImportLine, state: State): Boolean {

        val candidates = state.context.invoicePayments.filter { state.isFree(it) }

        if (line.kind != OfxTransactionKind.INVOICE_PAYMENT || line.isCredit || candidates.isEmpty()) {
            return false
        }

        line.action = ImportAction.INVOICE_PAYMENT
        line.link = candidates.firstOrNull { sameValue(it, line) }?.also { state.use(it) }

        return true
    }

    private fun registeredTransfer(line: ImportLine, state: State): Boolean {

        val walletId = state.import.wallet!!.id

        val candidate = state.context.transfers.firstOrNull { transfer ->
            state.isFree(transfer) &&
                sameValue(transfer, line) &&
                (if (line.isCredit) transfer.toWalletId else transfer.fromWalletId) == walletId &&
                abs(ChronoUnit.DAYS.between(transfer.date!!, line.postedOn)) <= TRANSFER_DATE_TOLERANCE_DAYS
        } ?: return false

        line.alreadyRegistered = true

        if (line.isCredit) {
            line.action = ImportAction.IGNORE
            line.ignoreReason = ImportLine.ALREADY_REGISTERED
            state.use(candidate)
        } else {
            link(line, candidate, state)
        }

        return true
    }

    private fun transferByMemory(line: ImportLine, key: String, state: State): Boolean {

        val memory = state.context.memories[key] ?: return false

        val wallet = memory.wallet

        val transfer = memory.action == ImportAction.TRANSFER &&
            !line.isCredit &&
            wallet != null &&
            wallet.active &&
            wallet.id != state.import.wallet!!.id

        if (transfer) {
            line.action = ImportAction.TRANSFER
            line.targetWallet = wallet
            line.fromMemory = true
        }

        return transfer || ignoreByMemory(line, memory)
    }

    private fun compartmentByMemory(line: ImportLine, key: String, state: State): Boolean {

        val memory = state.context.memories[key] ?: return false

        val compartment = memory.compartment

        val remembered = memory.action == ImportAction.COMPARTMENT &&
            compartment != null &&
            compartment.walletId == state.import.wallet!!.id

        if (remembered) {
            line.action = ImportAction.COMPARTMENT
            line.targetCompartment = compartment
            line.fromMemory = true
        }

        return remembered
    }

    private fun ignoreByMemory(line: ImportLine, memory: ImportNameMemory): Boolean {

        val ignore = memory.action == ImportAction.IGNORE

        if (ignore) {
            line.action = ImportAction.IGNORE
            line.fromMemory = true
        }

        return ignore
    }

    private fun createWithMemory(line: ImportLine, key: String, state: State) {

        line.action = ImportAction.CREATE

        applyMemory(line, state.context.memories[key])
    }

    private fun applyMemory(line: ImportLine, memory: ImportNameMemory?) {

        if (memory == null) {
            return
        }

        val classificationType = if (line.isCredit) Movement.Type.INCOME.name else Movement.Type.EXPENSE.name

        line.fromMemory = true
        memory.displayName?.let { line.name = it }
        line.costCenter = memory.costCenter
        line.classification = memory.classification?.takeIf { it.type == classificationType }
    }

    private fun link(line: ImportLine, candidate: ImportCandidate, state: State) {

        line.action = ImportAction.LINK
        line.link = candidate
        state.use(candidate)
    }

    private fun sameValue(candidate: ImportCandidate, line: ImportLine): Boolean =
        candidate.value.compareTo(line.absoluteValue) == 0

    private fun sameInstallment(candidate: ImportCandidate, line: ImportLine): Boolean =
        if (line.installment != null) {
            candidate.installment == line.installment && candidate.installments == line.installments
        } else {
            candidate.installments == null
        }

    private fun sameName(candidate: ImportCandidate, key: String, state: State): Boolean =
        matchesKey(candidate.name, key, state)

    private fun matchesKey(name: String, key: String, state: State): Boolean {

        val normalized = state.names.of(name)
        val displayKey = state.context.memories[key]?.displayName?.let { state.names.of(it) }

        return normalized == key || normalized == displayKey
    }

    private fun pairLines(import: Import, transactions: List<OfxTransaction>): Map<Int, LinePairing> {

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

    private class State(
        val import: Import,
        val context: ImportSuggestionContext,
        val names: NormalizedNames
    ) {

        val imported = ImportedLineIndex(context.importedBefore, import.isCard, names)

        private val used = mutableSetOf<Pair<ImportCandidateKind, Long>>()

        fun isFree(candidate: ImportCandidate): Boolean = (candidate.kind to candidate.id) !in used

        fun use(candidate: ImportCandidate) {
            used.add(candidate.kind to candidate.id)
        }
    }

    companion object {
        private const val TRANSFER_DATE_TOLERANCE_DAYS = 3L
    }
}
