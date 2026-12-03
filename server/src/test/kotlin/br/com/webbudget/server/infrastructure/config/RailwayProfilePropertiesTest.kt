package br.com.webbudget.server.infrastructure.config

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.io.ClassPathResource
import org.springframework.mock.env.MockEnvironment

class RailwayProfilePropertiesTest {

    @Test
    fun `should turn the demo mode on and the totp requirement off`() {

        val environment = railwayEnvironment()

        assertThat(environment.getProperty("web-budget.demo-mode.enabled", Boolean::class.java)).isTrue()
        assertThat(environment.getProperty("web-budget.security.totp.required", Boolean::class.java)).isFalse()
    }

    @Test
    fun `should listen on every address to be reachable by the private network`() {

        assertThat(railwayEnvironment().getProperty("server.address")).isEqualTo("::")
    }

    @Test
    fun `should keep the remote ip valve away from the forwarded chain that the resolver reads`() {

        val environment = railwayEnvironment()

        assertThat(environment.getProperty("server.tomcat.remoteip.remote-ip-header")).isEqualTo("X-Unused-Remote-Ip")
        assertThat(environment.getProperty("web-budget.security.client-ip.trusted-proxy-count", Int::class.java)).isEqualTo(2)
    }

    @Test
    fun `should let the trusted proxy count be overridden by the environment`() {

        val environment = railwayEnvironment(MockEnvironment().withProperty("CLIENT_IP_TRUSTED_PROXY_COUNT", "3"))

        assertThat(environment.getProperty("web-budget.security.client-ip.trusted-proxy-count", Int::class.java)).isEqualTo(3)
    }

    @Test
    fun `should keep the connections alive for the database of the platform`() {

        val environment = railwayEnvironment()

        assertThat(environment.getProperty("spring.datasource.hikari.max-lifetime", Long::class.java)).isEqualTo(300000L)
        assertThat(environment.getProperty("spring.datasource.hikari.keepalive-time", Long::class.java)).isEqualTo(120000L)
        assertThat(environment.getProperty("spring.datasource.hikari.connection-timeout", Long::class.java)).isEqualTo(10000L)
        assertThat(environment.getProperty("spring.datasource.hikari.validation-timeout", Long::class.java)).isEqualTo(5000L)
    }

    private fun railwayEnvironment(overrides: MockEnvironment = MockEnvironment()): StandardEnvironment {

        val environment = StandardEnvironment()

        listOf("prod", "railway").forEach { profile ->
            YamlPropertySourceLoader().load(profile, ClassPathResource("application-$profile.yaml"))
                .forEach { environment.propertySources.addFirst(it) }
        }

        overrides.propertySources.forEach { environment.propertySources.addFirst(it) }

        return environment
    }
}
