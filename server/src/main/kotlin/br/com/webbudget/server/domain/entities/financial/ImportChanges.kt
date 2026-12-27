package br.com.webbudget.server.domain.entities.financial

import java.util.UUID

class ImportLinkReference(
    val kind: ImportCandidateKind,
    val externalId: UUID
)

class ImportLineUpdate(
    val line: ImportLine,
    val propagatedLines: Int
)

class ImportLineChange(
    val name: String? = null,
    val action: ImportAction? = null,
    val costCenter: CostCenterReference? = null,
    val classification: ClassificationReference? = null,
    val wallet: WalletReference? = null,
    val compartment: ImportCompartment? = null,
    val link: ImportLinkReference? = null,
    val installment: Int? = null,
    val installments: Int? = null,
    val openEnded: Boolean = false
)

class ImportSave(
    val import: Import,
    val lines: List<ImportLine>,
    val invoice: Invoice?
)

class ImportReimbursementChange(
    val import: Import,
    val reimbursement: ImportReimbursement?
)
