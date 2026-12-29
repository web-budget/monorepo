package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.ImportNameMemory
import br.com.webbudget.server.domain.entities.financial.ImportSuggestionContext
import br.com.webbudget.server.domain.entities.financial.Movement

internal data class Establishment(val key: String, val derivedKey: String, val memory: ImportNameMemory?)

internal class ImportSuggestionState(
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

    fun applyMemory(line: ImportLine, memory: ImportNameMemory?) {

        if (memory == null) {
            return
        }

        val classificationType = if (line.isCredit) Movement.Type.INCOME else Movement.Type.EXPENSE

        line.fromMemory = true
        memory.displayName?.let { line.name = it }
        line.costCenter = memory.costCenter
        line.classification = memory.classification?.takeIf { it.type == classificationType }
    }
}
