package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.entities.financial.ImportBlocker
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.entities.financial.Movement
import java.time.LocalDate

interface ImportSaver {

    fun supports(import: Import): Boolean

    fun save(import: Import, lines: List<ImportLine>, invoice: Invoice?, today: LocalDate)

    fun undo(import: Import, lines: List<ImportLine>)

    fun blockers(import: Import, lines: List<ImportLine>, reimbursementMovement: Movement?): List<ImportBlocker>
}
