package br.com.webbudget.server.utilities

import br.com.webbudget.server.domain.entities.administration.AccountActivationAttempt
import br.com.webbudget.server.domain.entities.administration.PasswordRecoverAttempt
import br.com.webbudget.server.domain.entities.administration.normalizedEmail
import br.com.webbudget.server.infrastructure.repository.administration.AccountActivationAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import org.jooq.impl.DSL

fun AccountActivationAttemptRepository.findByUserEmail(email: String): List<AccountActivationAttempt> =
    find { _, users -> DSL.lower(users.EMAIL).eq(email.normalizedEmail()) }

fun PasswordRecoverAttemptRepository.findByUserEmail(email: String): List<PasswordRecoverAttempt> =
    find { _, users -> DSL.lower(users.EMAIL).eq(email.normalizedEmail()) }
