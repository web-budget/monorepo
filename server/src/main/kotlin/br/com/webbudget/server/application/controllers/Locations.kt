package br.com.webbudget.server.application.controllers

import org.springframework.web.servlet.support.ServletUriComponentsBuilder
import java.net.URI
import java.util.UUID

fun locationOf(id: UUID?): URI = ServletUriComponentsBuilder.fromCurrentRequest()
    .path("/{id}")
    .buildAndExpand(id)
    .toUri()
