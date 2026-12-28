package br.com.webbudget.server.domain.entities.registration

import java.time.LocalDate

class CompartmentSchedule(
    val compartment: Compartment,
    val today: LocalDate
)
