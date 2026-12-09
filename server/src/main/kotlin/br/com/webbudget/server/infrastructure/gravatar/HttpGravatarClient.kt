package br.com.webbudget.server.infrastructure.gravatar

import br.com.webbudget.server.infrastructure.config.GravatarProperties
import io.github.oshai.kotlinlogging.KotlinLogging
import org.springframework.http.HttpStatus
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import java.net.http.HttpClient
import java.time.Duration

private val logger = KotlinLogging.logger {}

@Component
class HttpGravatarClient(
    private val gravatarProperties: GravatarProperties,
    timeout: Duration = DEFAULT_TIMEOUT
) : GravatarClient {

    private val restClient = RestClient.builder()
        .requestFactory(
            JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(timeout).build())
                .also { it.setReadTimeout(timeout) }
        )
        .build()

    override fun fetch(hash: String): GravatarResult = try {
        restClient.get()
            .uri("${gravatarProperties.baseUrl}/{hash}?d=404&s=80", hash)
            .exchange { _, response ->
                val contentType = response.headers.contentType
                when {
                    response.statusCode == HttpStatus.NOT_FOUND -> GravatarResult.NotFound
                    response.statusCode == HttpStatus.OK && contentType?.type == IMAGE_TYPE ->
                        GravatarResult.Found(response.body.readAllBytes(), contentType)

                    else -> {
                        logger.warn { "Gravatar answered an unexpected response: ${response.statusCode}, $contentType" }
                        GravatarResult.Failed
                    }
                }
            }
    } catch (exception: RuntimeException) {
        logger.warn { "Gravatar request failed: ${exception.javaClass.simpleName}" }
        GravatarResult.Failed
    }

    companion object {
        private val DEFAULT_TIMEOUT = Duration.ofSeconds(3)
        private const val IMAGE_TYPE = "image"
    }
}
