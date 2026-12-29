package br.com.webbudget.server.domain.exceptions

import br.com.webbudget.server.domain.exceptions.ErrorCodes.SERVER_BUSY
import org.springframework.http.HttpStatus

class ServerBusyException : DomainException(
    "The server is busy, try again in a few seconds",
    SERVER_BUSY,
    status = HttpStatus.SERVICE_UNAVAILABLE
)
