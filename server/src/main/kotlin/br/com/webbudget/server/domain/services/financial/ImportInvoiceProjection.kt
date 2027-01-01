package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidateKind
import br.com.webbudget.server.domain.entities.financial.ImportLine
import br.com.webbudget.server.domain.entities.financial.Invoice
import org.springframework.stereotype.Component
import java.math.BigDecimal

@Component
class ImportInvoiceProjection {

    fun afterSave(invoice: Invoice, lines: List<ImportLine>): BigDecimal =
        lines.fold(invoice.value) { total, line -> total.add(invoiceEffect(line)) }

    private fun invoiceEffect(line: ImportLine): BigDecimal = when (line.action) {
        ImportAction.CREATE -> line.value.negate()
        ImportAction.CREATE_RECURRING, ImportAction.LAUNCH_RECURRING -> line.absoluteValue
        ImportAction.LINK -> line.link?.let { link ->
            if (link.kind == ImportCandidateKind.PURCHASE) line.absoluteValue.subtract(link.value) else line.absoluteValue
        } ?: BigDecimal.ZERO

        else -> BigDecimal.ZERO
    }
}
