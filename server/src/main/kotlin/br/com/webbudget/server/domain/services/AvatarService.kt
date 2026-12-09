package br.com.webbudget.server.domain.services

import br.com.webbudget.server.infrastructure.config.GravatarProperties
import br.com.webbudget.server.infrastructure.gravatar.GravatarClient
import br.com.webbudget.server.infrastructure.gravatar.GravatarResult
import org.springframework.stereotype.Service
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

@Service
class AvatarService(
    private val gravatarProperties: GravatarProperties,
    private val gravatarClient: GravatarClient,
    private val clock: Clock
) {

    private val cache = ConcurrentHashMap<String, CachedAvatar>()

    internal val cachedEntries: Int get() = cache.size

    fun avatarOf(email: String): GravatarResult.Found? {

        if (!gravatarProperties.enabled) {
            return null
        }

        val hash = hashOf(email)
        val now = clock.instant()

        val cached = cache[hash]?.takeIf { it.expiresAt.isAfter(now) }

        val result = cached?.result ?: fetchAndStore(hash, now)

        return result as? GravatarResult.Found
    }

    private fun fetchAndStore(hash: String, now: Instant): GravatarResult {

        val result = gravatarClient.fetch(hash)

        val validity = if (result is GravatarResult.Failed) FAILURE_VALIDITY else RESULT_VALIDITY

        cache.values.removeIf { it.expiresAt.isBefore(now) }

        cache[hash] = CachedAvatar(result, now.plus(validity))

        return result
    }

    private data class CachedAvatar(val result: GravatarResult, val expiresAt: Instant)

    companion object {

        private val RESULT_VALIDITY = Duration.ofHours(24)
        private val FAILURE_VALIDITY = Duration.ofMinutes(5)

        fun hashOf(email: String): String = sha256Hex(email.trim().lowercase().toByteArray())

        fun sha256Hex(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    }
}
