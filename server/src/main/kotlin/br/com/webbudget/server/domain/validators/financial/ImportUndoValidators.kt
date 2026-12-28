package br.com.webbudget.server.domain.validators.financial

import br.com.webbudget.server.domain.entities.financial.Import
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_NOT_DISCARDABLE
import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_NOT_SAVED
import br.com.webbudget.server.domain.validators.BusinessValidator
import br.com.webbudget.server.domain.validators.OnDeleteValidation
import br.com.webbudget.server.domain.validators.OnUndoValidation
import org.springframework.stereotype.Component

interface ImportUndoValidator : BusinessValidator<Import>

@Component
@OnUndoValidation
class ImportUndoStatusValidator : ImportUndoValidator {

    override fun validate(value: Import) {
        if (value.status != Import.Status.SAVED) {
            throw DomainException.conflict(message = "The import is not saved", error = IMPORT_NOT_SAVED)
        }
    }
}

@Component
@OnDeleteValidation
class ImportDiscardStatusValidator : ImportValidator {

    override fun validate(value: Import) {
        if (value.status == Import.Status.SAVED || value.status == Import.Status.UNDONE) {
            throw DomainException.conflict(message = "A saved import cannot be discarded", error = IMPORT_NOT_DISCARDABLE)
        }
    }
}
