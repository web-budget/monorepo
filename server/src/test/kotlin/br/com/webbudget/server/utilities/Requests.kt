package br.com.webbudget.server.utilities

import org.springframework.http.MediaType
import org.springframework.test.web.servlet.client.RestTestClient
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec

fun RestTestClient.postJson(uri: String, body: String, headers: Map<String, String> = emptyMap()): ResponseSpec {

    val request = post()
        .uri(uri)
        .contentType(MediaType.APPLICATION_JSON)

    headers.forEach { (name, value) -> request.header(name, value) }

    return request.body(body).exchange()
}

fun RestTestClient.postLogin(email: String, password: String, headers: Map<String, String> = emptyMap()): ResponseSpec =
    postJson("/private/v1/auth/login", """{"email": "$email", "password": "$password"}""", headers)

fun RestTestClient.createMovement(
    name: String,
    type: String,
    value: String,
    period: String,
    classification: String,
    costCenter: String,
    wallet: String? = null,
    dueDate: String? = null
): ResponseSpec {

    val due = dueDate?.let { """, "dueDate": "$it"""" }.orEmpty()
    val payment = wallet?.let { """, "payment": {"wallet": "$it"}""" }.orEmpty()

    return postJson(
        "/private/v1/financial/movements",
        """
        {"name": "$name", "type": "$type", "value": $value, "financialPeriod": "$period",
         "classification": "$classification", "costCenter": "$costCenter"$due$payment}
        """.trimIndent()
    )
}

fun RestTestClient.assertTotal(uri: String, expected: Int) {
    get()
        .uri(uri)
        .exchange()
        .expectStatus().isOk
        .expectBody()
        .jsonPath("$.page.totalElements").isEqualTo(expected)
}
