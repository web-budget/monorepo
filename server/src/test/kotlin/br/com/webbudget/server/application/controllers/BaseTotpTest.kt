package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.PasswordHashProbe
import br.com.webbudget.server.TotpAndGoogleEnabled
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.services.administration.TotpService
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.config.security.IpAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.SecurityProperties
import br.com.webbudget.server.infrastructure.config.security.TotpAttemptLimiter
import br.com.webbudget.server.infrastructure.repository.administration.TrustedDeviceRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.jooq.administration.tables.references.TRUSTED_DEVICES
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import dev.samstevens.totp.code.DefaultCodeGenerator
import dev.samstevens.totp.time.SystemTimeProvider
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

@TotpAndGoogleEnabled
abstract class BaseTotpTest : BaseIntegrationTest() {

    @Autowired
    protected lateinit var passwordHashProbe: PasswordHashProbe

    @Autowired
    protected lateinit var dsl: DSLContext

    @Autowired
    protected lateinit var userRepository: UserRepository

    @Autowired
    protected lateinit var userService: UserService

    @Autowired
    protected lateinit var totpService: TotpService

    @Autowired
    protected lateinit var trustedDeviceRepository: TrustedDeviceRepository

    @Autowired
    protected lateinit var totpAttemptLimiter: TotpAttemptLimiter

    @Autowired
    protected lateinit var ipAttemptLimiter: IpAttemptLimiter

    @Autowired
    protected lateinit var securityProperties: SecurityProperties

    protected val accountMaxAttempts: Int
        get() = securityProperties.totp.accountLockout.maxAttempts

    protected lateinit var adminSecret: String

    protected var address = ""

    override fun loginBeforeEach() {
        forgetAdministratorTotp()
        adminSecret = totpService.generateSecret()
        enableTotp(User.ADMIN_USERNAME, adminSecret)
        sessionCookies.header = login(User.ADMIN_USERNAME, ADMIN_PASSWORD, codeFor(adminSecret))
    }

    @BeforeEach
    fun beSeenFromAnotherAddress() {
        nextAddress()
    }

    @AfterEach
    fun forgetAdministratorTotp() {
        val admin = userRepository.findByEmail(User.ADMIN_USERNAME)!!
        trustedDeviceRepository.deleteByUserId(admin.id!!)
        userRepository.resetTotp(admin.id!!)
    }

    protected fun nextAddress() {
        address = "198.51.100.${ADDRESS_COUNTER.incrementAndGet() % 250 + 1}"
    }

    protected fun createTotpUser(email: String): String {

        createLoginUser(email, PASSWORD)

        val secret = totpService.generateSecret()

        enableTotp(email, secret)

        return secret
    }

    protected fun otherSecret(): String = dsl.select(USERS.TOTP_SECRET).from(USERS).where(USERS.EMAIL.eq(OTHER_EMAIL)).fetchSingle(USERS.TOTP_SECRET)!!

    protected fun enableTotp(email: String, secret: String) {
        val id = userId(email)
        userRepository.updateTotpSecret(id, secret)
        userRepository.enableTotp(id, secret)
    }

    protected fun userId(email: String): Long = userRepository.findByEmail(email)!!.id!!

    protected fun storedSecret(user: User): String? = userRepository.findTotpSecret(user.id!!)

    protected fun totpEnabled(user: User): Boolean = userRepository.findByEmail(user.email)!!.totpEnabled

    protected fun trustedDeviceCount(): Int = dsl.fetchCount(TRUSTED_DEVICES)

    protected fun codeFor(secret: String): String =
        DefaultCodeGenerator().generate(secret, Math.floorDiv(SystemTimeProvider().time, TIME_STEP_IN_SECONDS))

    protected fun wrongCodeFor(secret: String): String {

        val step = Math.floorDiv(SystemTimeProvider().time, TIME_STEP_IN_SECONDS)
        val validCodes = (-1L..1L).map { DefaultCodeGenerator().generate(secret, step + it) }.toSet()

        return (0..999_999).map { "%06d".format(it) }.first { it !in validCodes }
    }

    protected fun enroll(email: String, password: String): String {

        var secret = ""

        post("totp/enroll", """{"email": "$email", "password": "$password"}""")
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.secretKey").value<String> { secret = it }

        return secret
    }

    protected fun trustDevice(email: String, secret: String): String {

        var cookie = ""

        postLogin(email, PASSWORD, code = codeFor(secret), trustDevice = true)
            .expectStatus().isOk
            .expectHeader().values("Set-Cookie") { cookies -> cookie = cookies.first { it.startsWith("trusted_device=") } }

        return cookie
    }

    protected fun cookieToken(setCookie: String): String = setCookie.substringBefore(";").substringAfter("=")

    protected fun authenticateAs(email: String, password: String, secret: String) {
        sessionCookies.header = login(email, password, codeFor(secret))
    }

    protected fun resetTotp(id: UUID): ResponseSpec = restTestClient.patch()
        .uri("/private/v1/administration/users/$id/totp-reset")
        .exchange()

    protected fun post(path: String, body: String): ResponseSpec = restTestClient.post()
        .uri("$AUTH_URL/$path")
        .header("X-Forwarded-For", address)
        .contentType(MediaType.APPLICATION_JSON)
        .body(body)
        .exchange()

    protected fun postLogin(
        email: String,
        password: String,
        code: String? = null,
        trustDevice: Boolean = false,
        deviceToken: String? = null,
        from: String = address
    ): ResponseSpec {

        val fields = listOfNotNull(
            """"email": "$email"""",
            """"password": "$password"""",
            code?.let { """"totpCode": "$it"""" },
            """"trustDevice": $trustDevice"""
        ).joinToString(", ")

        val request = restTestClient.post()
            .uri("$AUTH_URL/login")
            .header("User-Agent", USER_AGENT)
            .header("X-Forwarded-For", from)
            .contentType(MediaType.APPLICATION_JSON)

        deviceToken?.let { request.header("Cookie", "${sessionCookies.header}; trusted_device=$it") }

        return request.body("{$fields}").exchange()
    }

    companion object {
        const val AUTH_URL = "/private/v1/auth"
        const val EMAIL = "totp@webbudget.com.br"
        const val OTHER_EMAIL = "totp-other@webbudget.com.br"
        const val PASSWORD = "totp-password"
        const val TOTP_MAX_ATTEMPTS = 3
        const val IP_MAX_ATTEMPTS = 5
        const val TIME_STEP_IN_SECONDS = 30L
        const val USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0"

        val ADDRESS_COUNTER = AtomicInteger()
    }
}
