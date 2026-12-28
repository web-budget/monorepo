package br.com.webbudget.server.domain.entities.financial

import java.time.LocalDate

class PaymentSchedule(
    val paidOn: LocalDate,
    val today: LocalDate
)
