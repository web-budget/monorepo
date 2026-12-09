package br.com.webbudget.server.infrastructure.config

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("web-budget.gravatar")
data class GravatarProperties(
    val enabled: Boolean = true,
    val baseUrl: String = "https://gravatar.com/avatar"
)
