package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyLoginAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class LoginAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) : AttemptLimiter(securityProperties.login, clock, ::TooManyLoginAttemptsException)
