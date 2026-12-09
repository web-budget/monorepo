package br.com.webbudget.server.infrastructure.gravatar

import org.springframework.http.MediaType

interface GravatarClient {

    fun fetch(hash: String): GravatarResult
}

sealed interface GravatarResult {

    data class Found(val bytes: ByteArray, val contentType: MediaType) : GravatarResult

    data object NotFound : GravatarResult

    data object Failed : GravatarResult
}
