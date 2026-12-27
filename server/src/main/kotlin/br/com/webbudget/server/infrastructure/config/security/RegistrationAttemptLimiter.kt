package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyRegistrationAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class RegistrationAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) : AttemptLimiter(securityProperties.registrationLimit, clock, ::TooManyRegistrationAttemptsException)
