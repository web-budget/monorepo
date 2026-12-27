package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyPasswordChangeAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class PasswordChangeAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) : AttemptLimiter(securityProperties.passwordChange, clock, ::TooManyPasswordChangeAttemptsException)
