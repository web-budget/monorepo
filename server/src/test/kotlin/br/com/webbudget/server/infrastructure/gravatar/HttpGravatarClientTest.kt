package br.com.webbudget.server.infrastructure.gravatar

import br.com.webbudget.server.infrastructure.config.GravatarProperties
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import java.net.InetAddress
import java.net.InetSocketAddress
import java.time.Duration

class HttpGravatarClientTest {

    private lateinit var server: HttpServer

    private lateinit var client: HttpGravatarClient

    private var requestedUri: String? = null

    private var handler: (HttpExchange) -> Unit = {}

    @BeforeEach
    fun startServer() {

        server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext("/avatar") { exchange ->
            requestedUri = exchange.requestURI.toString()
            handler(exchange)
            exchange.close()
        }
        server.start()

        client = HttpGravatarClient(
            GravatarProperties(baseUrl = "http://127.0.0.1:${server.address.port}/avatar"),
            Duration.ofMillis(300)
        )
    }

    @AfterEach
    fun stopServer() {
        server.stop(0)
    }

    @Test
    fun `should turn an image answer into the found photo`() {

        handler = { exchange -> respond(exchange, 200, "image/png", PNG_BYTES) }

        val result = client.fetch("some-hash")

        assertThat(result).isInstanceOf(GravatarResult.Found::class.java)
        result as GravatarResult.Found
        assertThat(result.bytes).isEqualTo(PNG_BYTES)
        assertThat(result.contentType).isEqualTo(MediaType.IMAGE_PNG)
    }

    @Test
    fun `should ask for the photo with the not found default and the size of 80`() {

        handler = { exchange -> respond(exchange, 404, "text/html", "Not found".toByteArray()) }

        client.fetch("some-hash")

        assertThat(requestedUri).isEqualTo("/avatar/some-hash?d=404&s=80")
    }

    @Test
    fun `should turn a not found answer into not found`() {

        handler = { exchange -> respond(exchange, 404, "text/html", "Not found".toByteArray()) }

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.NotFound)
    }

    @Test
    fun `should turn a server error into a failure`() {

        handler = { exchange -> respond(exchange, 500, "text/html", "Error".toByteArray()) }

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.Failed)
    }

    @Test
    fun `should turn an answer that is not an image into a failure`() {

        handler = { exchange -> respond(exchange, 200, "text/html", "<html></html>".toByteArray()) }

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.Failed)
    }

    @Test
    fun `should turn an answer without content type into a failure`() {

        handler = { exchange -> exchange.sendResponseHeaders(204, -1) }

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.Failed)
    }

    @Test
    fun `should turn an answer slower than the timeout into a failure`() {

        handler = { exchange ->
            Thread.sleep(SLOW_ANSWER_MILLIS)
            respond(exchange, 200, "image/png", PNG_BYTES)
        }

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.Failed)
    }

    @Test
    fun `should turn an unreachable server into a failure`() {

        server.stop(0)

        assertThat(client.fetch("some-hash")).isEqualTo(GravatarResult.Failed)
    }

    private fun respond(exchange: HttpExchange, status: Int, contentType: String, body: ByteArray) {
        exchange.responseHeaders.add("Content-Type", contentType)
        exchange.sendResponseHeaders(status, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }

    companion object {
        private const val SLOW_ANSWER_MILLIS = 1500L
        private val PNG_BYTES = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 1, 2, 3)
    }
}
