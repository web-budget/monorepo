package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.OfxTransactionKind
import java.time.temporal.ChronoUnit
import kotlin.math.abs

internal object WalletSuggestionRules : ImportSuggestionRules() {

    private const val TRANSFER_DATE_TOLERANCE_DAYS = 3L

    fun suggest(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): Boolean =
        invoicePayment(line, state) ||
            linkByMemory(line, establishment, state) ||
            registeredTransfer(line, state) ||
            linkEstimateByMemory(line, establishment, state) ||
            transferByMemory(line, establishment, state) ||
            compartmentByMemory(line, establishment, state)

    private fun invoicePayment(line: ImportLine, state: ImportSuggestionState): Boolean {

        val candidates = state.context.invoicePayments.filter { state.isFree(it) }

        if (line.kind != OfxTransactionKind.INVOICE_PAYMENT || line.isCredit || candidates.isEmpty()) {
            return false
        }

        line.action = ImportAction.INVOICE_PAYMENT
        line.link = candidates.firstOrNull { sameValue(it, line) }?.also { state.use(it) }

        return true
    }

    private fun registeredTransfer(line: ImportLine, state: ImportSuggestionState): Boolean {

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

    private fun transferByMemory(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): Boolean {

        val memory = establishment.memory ?: return false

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

    private fun compartmentByMemory(line: ImportLine, establishment: Establishment, state: ImportSuggestionState): Boolean {

        val memory = establishment.memory ?: return false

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
}
