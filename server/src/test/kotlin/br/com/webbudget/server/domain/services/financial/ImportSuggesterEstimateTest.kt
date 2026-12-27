package br.com.webbudget.server.domain.services.financial

import br.com.webbudget.server.domain.entities.financial.ImportAction
import br.com.webbudget.server.domain.entities.financial.ImportCandidate
import br.com.webbudget.server.domain.entities.financial.Movement
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate

class ImportSuggesterEstimateTest : BaseImportSuggesterTest() {

    @Test
    fun `should link the estimated movement of the card with a different value, asking the name of an installment`() {

        val energy = movement(10, "Power plant", "100.00", recurringId = 5, recurringCardId = 1, estimated = true)
        val phone = movement(11, "Phone 3/10", "90.00", recurringId = 6, recurringCardId = 1, installment = 3, installments = 10, estimated = true)
        val otherCard = movement(12, "Water", "50.00", recurringId = 7, recurringCardId = 99, estimated = true)
        val informed = movement(13, "Gas", "70.00", recurringId = 8, recurringCardId = 1)

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-99.00", "Tv shop", installment = 3, installments = 10),
                transaction("2", "-99.00", "Phone", installment = 4, installments = 10),
                transaction("3", "-99.00", "Phone", installment = 3, installments = 10),
                transaction("4", "-120.00", "Power plant"),
                transaction("5", "-60.00", "Water"),
                transaction("6", "-75.00", "Gas")
            ),
            context(movements = listOf(energy, phone, otherCard, informed))
        )

        assertThat(lines.map { it.link }).containsExactly(null, null, phone, energy, null, null)
        assertThat(lines.map { it.differentValue }).containsExactly(false, false, true, true, false, false)
        assertThat(lines[3].action).isEqualTo(ImportAction.LINK)
        assertThat(lines[3].fromMemory).isFalse()
    }

    @Test
    fun `should link the estimated movement by the name memory with a different value`() {

        val estimate = movement(10, "Water company", "100.00", recurringId = 7, estimated = true)
        val income = movement(11, "Water refund", "100.00", recurringId = 8, estimated = true, type = Movement.Type.INCOME)
        val informed = movement(12, "Internet", "100.00", recurringId = 9)

        val memories = memories(
            memory("Water co", ImportAction.LINK, recurringId = 7, displayName = "Water bill"),
            memory("Refund co", ImportAction.LINK, recurringId = 8),
            memory("Net co", ImportAction.LINK, recurringId = 9),
            memory("No recurring", ImportAction.LINK, recurringId = null)
        )

        val transactions = listOf(
            transaction("1", "-120.00", "No recurring"),
            transaction("2", "-120.00", "Water co"),
            transaction("3", "-120.00", "Refund co"),
            transaction("4", "130.00", "Refund co"),
            transaction("5", "-120.00", "Net co")
        )

        val lines = suggester.suggest(walletImport, transactions, context(movements = listOf(estimate, income, informed), memories = memories))

        assertThat(lines.map { it.link }).containsExactly(null, estimate, null, income, null)
        assertThat(lines[1].name).isEqualTo("Water bill")
        assertThat(lines[1].fromMemory).isTrue()
        assertThat(lines[1].differentValue).isTrue()

        val card = suggester.suggest(
            cardImport,
            listOf(transaction("2", "-120.00", "Water co", date = LocalDate.of(2026, 9, 1))),
            context(movements = listOf(estimate), memories = memories)
        )

        assertThat(card.single().link).isSameAs(estimate)
        assertThat(card.single().fromMemory).isTrue()
    }

    @Test
    fun `should prefer the movement of the same value over the estimated one`() {

        val estimate = movement(10, "Water company", "100.00", recurringId = 7, estimated = true)
        val exact = movement(11, "Water company", "120.00", recurringId = 7)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        val line = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-120.00", "Water co")),
            context(movements = listOf(estimate, exact), memories = memories)
        ).single()

        assertThat(line.link).isSameAs(exact)
        assertThat(line.differentValue).isFalse()
    }

    @Test
    fun `should pick the estimate of the period of the line date or of the closest one before, never a later one`() {

        val september = estimate(10, 9)
        val october = estimate(11, 10)
        val november = estimate(12, 11)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        fun links(movements: List<ImportCandidate>, vararg months: Int) = suggester.suggest(
            walletImport,
            months.mapIndexed { index, month -> transaction("$index", "-120.00", "Water co", date = LocalDate.of(2026, month, 15)) },
            context(movements = movements, memories = memories)
        ).map { it.link }

        val both = listOf(october, november)

        assertThat(links(both, 10, 11)).containsExactly(october, november)
        assertThat(links(both, 11, 10)).containsExactly(november, october)
        assertThat(links(listOf(november), 10)).containsExactly(null)
        assertThat(links(listOf(september, october), 11)).containsExactly(october)
        assertThat(links(listOf(september), 11)).containsExactly(september)
    }

    @Test
    fun `should link an estimate of the same value only in the period of the line`() {

        val october = estimate(11, 10)
        val november = estimate(12, 11)
        val cheaperNovember = estimate(13, 11, "90.00")
        val informed = movement(14, "Water company", "90.00", recurringId = 7)
        val memories = memories(memory("Water co", ImportAction.LINK, recurringId = 7))

        fun links(movements: List<ImportCandidate>, vararg lines: Pair<Int, String>) = suggester.suggest(
            walletImport,
            lines.mapIndexed { index, (month, amount) -> transaction("$index", amount, "Water co", date = LocalDate.of(2026, month, 15)) },
            context(movements = movements, memories = memories)
        ).map { it.link }

        assertThat(links(listOf(october, november), 11 to "-100.00", 10 to "-120.00")).containsExactly(november, october)
        assertThat(links(listOf(november), 10 to "-100.00")).containsExactly(null)
        assertThat(links(listOf(october, cheaperNovember), 11 to "-100.00")).containsExactly(cheaperNovember)
        assertThat(links(listOf(cheaperNovember, november), 11 to "-100.00")).containsExactly(november)
        assertThat(links(listOf(october, informed), 10 to "-90.00")).containsExactly(informed)
    }

    @Test
    fun `should link the estimate by the name memory in the card only with the same installment`() {

        val third = movement(10, "Course 3/10", "100.00", recurringId = 7, installment = 3, installments = 10, estimated = true)
        val memories = memories(memory("Course", ImportAction.LINK, recurringId = 7))

        val card = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-120.00", "Course", installment = 4, installments = 10),
                transaction("2", "-120.00", "Course", installment = 3, installments = 12),
                transaction("3", "-120.00", "Course"),
                transaction("4", "-120.00", "Course", installment = 3, installments = 10)
            ),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(card.map { it.link }).containsExactly(null, null, null, third)

        val account = suggester.suggest(
            walletImport,
            listOf(transaction("1", "-120.00", "Course")),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(account.single().link).isSameAs(third)
    }

    @Test
    fun `should link an estimate of the same value in the card only with the same installment`() {

        val third = movement(10, "Course 3/10", "100.00", recurringId = 7, installment = 3, installments = 10, estimated = true)
        val memories = memories(memory("Course", ImportAction.LINK, recurringId = 7))

        val lines = suggester.suggest(
            cardImport,
            listOf(
                transaction("1", "-100.00", "Course", installment = 4, installments = 10),
                transaction("2", "-100.00", "Course", installment = 3, installments = 10)
            ),
            context(movements = listOf(third), memories = memories)
        )

        assertThat(lines.map { it.link }).containsExactly(null, third)
    }
}
