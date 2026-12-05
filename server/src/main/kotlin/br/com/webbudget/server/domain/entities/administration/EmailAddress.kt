package br.com.webbudget.server.domain.entities.administration

fun String.normalizedEmail(): String = trim().lowercase()
