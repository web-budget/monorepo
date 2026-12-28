package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Invoice
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.NO_OPEN_INVOICE

object OpenInvoiceRule {

    fun violation(invoice: Invoice?): DomainException? =
        if (invoice?.isOpen() == true) {
            null
        } else {
            DomainException("The card has no open invoice in the financial period", NO_OPEN_INVOICE)
        }

    fun validate(invoice: Invoice?) {
        violation(invoice)?.let { throw it }
    }
}
