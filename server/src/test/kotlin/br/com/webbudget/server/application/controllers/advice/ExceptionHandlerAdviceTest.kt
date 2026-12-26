package br.com.webbudget.server.application.controllers.advice

import br.com.webbudget.server.BaseIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.core.io.ByteArrayResource
import org.springframework.http.MediaType
import org.springframework.util.LinkedMultiValueMap

class ExceptionHandlerAdviceTest : BaseIntegrationTest() {

    @Test
    fun `should answer a domain exception as problem detail with the error and parameters`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/domain")
            .exchange()
            .expectStatus().isBadRequest
            .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
            .expectBody()
            .jsonPath("$.status").isEqualTo(400)
            .jsonPath("$.detail").isEqualTo("Domain rule broken")
            .jsonPath("$.error").isEqualTo("some-rule")
            .jsonPath("$.parameters.field").isEqualTo("value")
    }

    @Test
    fun `should answer a conflict with the conflicting properties`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/conflict")
            .exchange()
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.error").isEqualTo("conflicting-properties")
            .jsonPath("$.parameters.field").isEqualTo("value")
    }

    @Test
    fun `should answer an application exception with its own status`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/application")
            .exchange()
            .expectStatus().isEqualTo(410)
            .expectBody()
            .jsonPath("$.error").isEqualTo("gone-for-good")
            .jsonPath("$.detail").isEqualTo("Gone for good")
            .jsonPath("$.parameters").doesNotExist()
    }

    @Test
    fun `should hide the details of an illegal argument`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/illegal-argument")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should hide the details of a data integrity violation`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/data-integrity")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("data-integrity-violation")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should answer a unique violation as a duplicated record`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/duplicated-record")
            .exchange()
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.status").isEqualTo(409)
            .jsonPath("$.error").isEqualTo("duplicated-record")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should answer a value too long as a generic bad request`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/value-too-long")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should answer a data integrity violation without a sql cause as a generic bad request`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/data-integrity-without-sql-cause")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should hide the details of a data access failure`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/data-access")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
    }

    @Test
    fun `should answer a deadlock as a concurrent update conflict`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/deadlock")
            .exchange()
            .expectStatus().isEqualTo(409)
            .expectBody()
            .jsonPath("$.error").isEqualTo("concurrent-update")
            .returnResult().responseBody!!.decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should answer unexpected failures with a generic internal error`() {

        val body = restTestClient.get()
            .uri("$ENDPOINT_URL/unexpected")
            .exchange()
            .expectStatus().is5xxServerError
            .expectBody()
            .jsonPath("$.error").isEqualTo("internal-error")
            .returnResult()
            .responseBodyContent
            .decodeToString()

        assertThat(body).doesNotContain("secret")
    }

    @Test
    fun `should answer validation failures with the violated fields`() {

        restTestClient.post()
            .uri("$ENDPOINT_URL/validation")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "   "}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.error").isEqualTo("field-validation-failed")
            .jsonPath("$.parameters.name").isEqualTo("is-null-or-blank")
    }

    @Test
    fun `should answer a malformed body as a bad request`() {

        restTestClient.post()
            .uri("$ENDPOINT_URL/validation")
            .contentType(MediaType.APPLICATION_JSON)
            .body("{not json")
            .exchange()
            .expectStatus().isBadRequest
            .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
    }

    @Test
    fun `should answer an unsupported method as a bad request`() {

        restTestClient.delete()
            .uri("$ENDPOINT_URL/domain")
            .exchange()
            .expectStatus().isEqualTo(405)
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
    }

    @Test
    fun `should answer a missing parameter as a bad request`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/required-parameter")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
    }

    @Test
    fun `should answer an unsupported media type as a bad request`() {

        restTestClient.post()
            .uri("$ENDPOINT_URL/validation")
            .contentType(MediaType.TEXT_PLAIN)
            .body("name")
            .exchange()
            .expectStatus().isEqualTo(415)
            .expectBody()
            .jsonPath("$.error").isEqualTo("bad-request")
    }

    @Test
    fun `should answer an upload above the limit with its own error`() {

        val oversized = object : ByteArrayResource(ByteArray(FILE_ABOVE_LIMIT_SIZE)) {
            override fun getFilename() = "oversized.ofx"
        }
        val parts = LinkedMultiValueMap<String, Any>().apply { add("file", oversized) }

        restTestClient.post()
            .uri("/private/v1/financial/imports")
            .contentType(MediaType.MULTIPART_FORM_DATA)
            .body(parts)
            .exchange()
            .expectStatus().isEqualTo(413)
            .expectBody()
            .jsonPath("$.error").isEqualTo("file-too-large")
    }

    @Test
    fun `should answer an unknown route as a resource not found`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/unknown-route")
            .exchange()
            .expectStatus().isNotFound
            .expectBody()
            .jsonPath("$.error").isEqualTo("resource-not-found")
    }

    @Test
    fun `should answer a server side failure of the framework as an internal error`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/missing-path-variable")
            .exchange()
            .expectStatus().isEqualTo(500)
            .expectBody()
            .jsonPath("$.error").isEqualTo("internal-error")
    }

    companion object {
        private const val ENDPOINT_URL = "/private/v1/error-probe"
        private const val FILE_ABOVE_LIMIT_SIZE = 6 * 1024 * 1024
    }
}
