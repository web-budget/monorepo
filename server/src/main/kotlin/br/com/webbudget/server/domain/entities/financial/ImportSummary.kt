package br.com.webbudget.server.domain.entities.financial

import java.math.BigDecimal

class ImportReimbursementDefaults(
    val name: String,
    val costCenter: CostCenterReference?,
    val classification: ClassificationReference?
)

class ImportTotals(
    val lines: Int,
    val pending: Int,
    val ignored: Int,
    val byAction: Map<ImportAction, Int>,
    val linkedTransfers: Int
) {

    companion object {

        fun of(lines: List<ImportLine>): ImportTotals {

            val byAction = lines.groupingBy { it.action }.eachCount()

            return ImportTotals(
                lines = lines.size,
                pending = lines.count { it.pendingReasons().isNotEmpty() },
                ignored = byAction[ImportAction.IGNORE] ?: 0,
                byAction = byAction,
                linkedTransfers = lines.count { it.action == ImportAction.LINK && it.link?.kind == ImportCandidateKind.TRANSFER }
            )
        }
    }
}

class ImportSummary(
    val totals: ImportTotals,
    val undoBlockers: List<ImportBlocker>,
    val unlinkedRecurring: List<ImportCandidate>,
    val fileTotal: BigDecimal?,
    val afterSave: BigDecimal,
    val ledgerBalance: BigDecimal?,
    val currentBalance: BigDecimal?,
    val ignoredCredits: BigDecimal,
    val totalAfterSave: BigDecimal? = null,
    val compartmentCount: Int = 0,
    val reimbursementMovement: Movement? = null,
    val reimbursementDefaults: ImportReimbursementDefaults? = null
)

class ImportBlocker(
    val reason: String,
    val position: Int? = null,
    val name: String? = null,
    val compartment: String? = null,
    val value: BigDecimal? = null
)
