package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyTotpAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class TotpAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) : AttemptLimiter(securityProperties.totp.lockout, clock, ::TooManyTotpAttemptsException)
