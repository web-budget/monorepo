package br.com.webbudget.server.infrastructure.config

import br.com.webbudget.server.infrastructure.config.security.SecurityProperties
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.io.ClassPathResource

class PasswordEncoderStrengthTest {

    @Test
    fun `should hash the passwords with strength 11 on the default configuration`() {

        val environment = StandardEnvironment()

        YamlPropertySourceLoader().load("application", ClassPathResource("application.yaml"))
            .forEach { environment.propertySources.addLast(it) }

        val securityProperties = Binder.get(environment)
            .bind("web-budget.security", SecurityProperties::class.java)
            .get()

        val hash = SecurityConfiguration().configurePasswordEncoder(securityProperties).encode("a-password")

        assertThat(hash).startsWith("\$2a\$11\$")
    }
}
