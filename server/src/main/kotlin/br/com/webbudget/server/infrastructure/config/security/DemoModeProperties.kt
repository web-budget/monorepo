package br.com.webbudget.server.infrastructure.config.security

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("web-budget.demo-mode")
data class DemoModeProperties(
    val enabled: Boolean = false
)
