package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.exceptions.TooManyRecoveryAttemptsException
import org.springframework.stereotype.Component
import java.time.Clock

@Component
class RecoveryAttemptLimiter(
    securityProperties: SecurityProperties,
    clock: Clock
) : AttemptLimiter(securityProperties.recoveryLimit, clock, ::TooManyRecoveryAttemptsException)
