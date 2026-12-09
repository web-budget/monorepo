package br.com.webbudget.server

import br.com.webbudget.server.domain.services.AvatarService
import br.com.webbudget.server.infrastructure.gravatar.GravatarClient
import br.com.webbudget.server.infrastructure.gravatar.GravatarResult
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

@TestConfiguration(proxyBeanMethods = false)
class GravatarTestConfiguration {

    @Bean
    @Primary
    fun fakeGravatarClient(): FakeGravatarClient = FakeGravatarClient()

    class FakeGravatarClient : GravatarClient {

        private val calls = ConcurrentHashMap<String, AtomicInteger>()

        override fun fetch(hash: String): GravatarResult {

            calls.computeIfAbsent(hash) { AtomicInteger() }.incrementAndGet()

            return if (hash == PHOTO_HASH) GravatarResult.Found(PHOTO_BYTES, MediaType.IMAGE_PNG) else GravatarResult.NotFound
        }

        fun callsFor(hash: String): Int = calls[hash]?.get() ?: 0
    }

    companion object {

        const val PHOTO_EMAIL = "avatar-photo@webbudget.com.br"

        val PHOTO_HASH: String = AvatarService.hashOf(PHOTO_EMAIL)

        val PHOTO_BYTES: ByteArray = byteArrayOf(
            0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
        )
    }
}
