package br.com.webbudget.server.application.mappers.registration

import br.com.webbudget.server.application.payloads.registration.FinancialPeriodCreateForm
import br.com.webbudget.server.application.payloads.registration.FinancialPeriodListView
import br.com.webbudget.server.application.payloads.registration.FinancialPeriodUpdateForm
import br.com.webbudget.server.application.payloads.registration.FinancialPeriodView
import br.com.webbudget.server.domain.entities.registration.FinancialPeriod
import br.com.webbudget.server.infrastructure.repository.registration.FinancialPeriodListing
import org.springframework.stereotype.Component
import java.time.LocalDate
import java.util.UUID

@Component
class FinancialPeriodMapper {

    fun mapToView(
        financialPeriod: FinancialPeriod,
        lastClosed: UUID?,
        lastStartingAt: LocalDate?,
        undoableImports: Int?
    ): FinancialPeriodView = FinancialPeriodView(
        id = financialPeriod.externalId!!,
        name = financialPeriod.name,
        startingAt = financialPeriod.startingAt,
        endingAt = financialPeriod.endingAt,
        status = financialPeriod.status.name,
        expired = financialPeriod.isExpired(LocalDate.now()),
        reopenable = financialPeriod.externalId == lastClosed,
        latest = financialPeriod.isLatest(lastStartingAt),
        undoableImports = undoableImports,
        expensesGoal = financialPeriod.expensesGoal,
        revenuesGoal = financialPeriod.revenuesGoal
    )

    fun mapToListView(listing: FinancialPeriodListing, lastClosed: UUID?): FinancialPeriodListView {

        val financialPeriod = listing.financialPeriod

        return FinancialPeriodListView(
            id = financialPeriod.externalId!!,
            name = financialPeriod.name,
            startingAt = financialPeriod.startingAt,
            endingAt = financialPeriod.endingAt,
            status = financialPeriod.status.name,
            expired = financialPeriod.isExpired(LocalDate.now()),
            reopenable = financialPeriod.externalId == lastClosed,
            revenuesGoal = financialPeriod.revenuesGoal,
            expensesGoal = financialPeriod.expensesGoal,
            result = listing.result
        )
    }

    fun mapToDomain(form: FinancialPeriodCreateForm): FinancialPeriod = FinancialPeriod(
        name = form.name!!,
        startingAt = form.startingAt!!,
        endingAt = form.endingAt!!,
        expensesGoal = form.expensesGoal,
        revenuesGoal = form.revenuesGoal
    )

    fun mapToDomain(form: FinancialPeriodUpdateForm, financialPeriod: FinancialPeriod): FinancialPeriod =
        financialPeriod.apply {
            this.name = form.name!!
            this.expensesGoal = form.expensesGoal
            this.revenuesGoal = form.revenuesGoal
        }
}
