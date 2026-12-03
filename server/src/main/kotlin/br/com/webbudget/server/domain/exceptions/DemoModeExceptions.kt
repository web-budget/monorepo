package br.com.webbudget.server.domain.exceptions

import br.com.webbudget.server.domain.exceptions.ErrorCodes.DEMO_MODE
import org.springframework.http.HttpStatus

class DemoModeRestrictedException : DomainException(
    "This action is not available in demonstration mode",
    DEMO_MODE,
    status = HttpStatus.FORBIDDEN
)

class DemoModeProtectedAccountException : DomainException(
    "This action is not available for the protected account in demonstration mode",
    DEMO_MODE,
    status = HttpStatus.FORBIDDEN
)
