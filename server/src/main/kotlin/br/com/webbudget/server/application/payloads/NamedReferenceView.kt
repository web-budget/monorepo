package br.com.webbudget.server.application.payloads

import java.util.UUID

data class NamedReferenceView(
    val id: UUID,
    val name: String
)
