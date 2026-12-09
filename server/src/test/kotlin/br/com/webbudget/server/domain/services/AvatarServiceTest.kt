package br.com.webbudget.server.domain.services

import br.com.webbudget.server.infrastructure.config.GravatarProperties
import br.com.webbudget.server.infrastructure.gravatar.GravatarClient
import br.com.webbudget.server.infrastructure.gravatar.GravatarResult
import br.com.webbudget.server.utilities.MutableClock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import java.time.Duration

class AvatarServiceTest {

    private val clock = MutableClock()

    private val client = ScriptedGravatarClient()

    private val service = AvatarService(GravatarProperties(), client, clock)

    @Test
    fun `should hash the trimmed lower case e-mail with SHA-256 as the gravatar documentation does`() {

        assertThat(AvatarService.hashOf("MyEmailAddress@example.com "))
            .isEqualTo("84059b07d4be67b806386c0aad8070a23f18836bbaae342275dc0a83414c32ee")
    }

    @Test
    fun `should ask the client for the hash of the e-mail`() {

        client.answer = FOUND

        val avatar = service.avatarOf("MyEmailAddress@example.com ")

        assertThat(avatar).isEqualTo(FOUND)
        assertThat(client.requestedHashes).containsExactly("84059b07d4be67b806386c0aad8070a23f18836bbaae342275dc0a83414c32ee")
    }

    @Test
    fun `should answer null without calling the client when gravatar is disabled`() {

        val disabledService = AvatarService(GravatarProperties(enabled = false), client, clock)

        assertThat(disabledService.avatarOf("user@example.com")).isNull()
        assertThat(client.requestedHashes).isEmpty()
    }

    @Test
    fun `should keep a found photo for twenty four hours`() {

        client.answer = FOUND

        service.avatarOf("user@example.com")
        clock.advance(Duration.ofHours(23))
        assertThat(service.avatarOf("user@example.com")).isEqualTo(FOUND)

        assertThat(client.requestedHashes).hasSize(1)

        clock.advance(Duration.ofHours(2))
        service.avatarOf("user@example.com")

        assertThat(client.requestedHashes).hasSize(2)
    }

    @Test
    fun `should keep the lack of a photo for twenty four hours`() {

        client.answer = GravatarResult.NotFound

        assertThat(service.avatarOf("user@example.com")).isNull()
        clock.advance(Duration.ofHours(23))
        assertThat(service.avatarOf("user@example.com")).isNull()

        assertThat(client.requestedHashes).hasSize(1)

        clock.advance(Duration.ofHours(2))
        service.avatarOf("user@example.com")

        assertThat(client.requestedHashes).hasSize(2)
    }

    @Test
    fun `should keep a failure for five minutes only`() {

        client.answer = GravatarResult.Failed

        assertThat(service.avatarOf("user@example.com")).isNull()
        clock.advance(Duration.ofMinutes(4))
        assertThat(service.avatarOf("user@example.com")).isNull()

        assertThat(client.requestedHashes).hasSize(1)

        clock.advance(Duration.ofMinutes(2))
        client.answer = FOUND

        assertThat(service.avatarOf("user@example.com")).isEqualTo(FOUND)
        assertThat(client.requestedHashes).hasSize(2)
    }

    @Test
    fun `should drop the expired entries when a new one is stored`() {

        client.answer = GravatarResult.Failed

        service.avatarOf("first@example.com")
        service.avatarOf("second@example.com")

        assertThat(service.cachedEntries).isEqualTo(2)

        clock.advance(Duration.ofMinutes(6))
        service.avatarOf("third@example.com")

        assertThat(service.cachedEntries).isEqualTo(1)
    }

    private class ScriptedGravatarClient : GravatarClient {

        var answer: GravatarResult = GravatarResult.NotFound

        val requestedHashes = mutableListOf<String>()

        override fun fetch(hash: String): GravatarResult {
            requestedHashes.add(hash)
            return answer
        }
    }

    companion object {
        private val FOUND = GravatarResult.Found(byteArrayOf(1, 2, 3), MediaType.IMAGE_PNG)
    }
}
