package br.com.webbudget.server

import org.springframework.test.context.TestPropertySource

@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
@TestPropertySource(
    properties = [
        "web-budget.demo-mode.enabled=true",
        "web-budget.google-auth.enabled=true",
        "web-budget.google-auth.client-id=test-google-client-id",
        "web-budget.google-auth.client-secret=test-google-client-secret",
        "web-budget.google-auth.client-base-url=http://client.test"
    ]
)
annotation class DemoModeEnabled
