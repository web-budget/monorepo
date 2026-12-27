package br.com.webbudget.server.application.controllers

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.PasswordHashProbe
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.services.administration.RecoverPasswordService
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.utilities.findByUserEmail
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType

class PasswordHashTransactionTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var passwordHashProbe: PasswordHashProbe

    @Autowired
    private lateinit var userService: UserService

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var recoverPasswordService: RecoverPasswordService

    @Autowired
    private lateinit var passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository

    @Autowired
    private lateinit var dsl: DSLContext

    @AfterEach
    fun removeForcedFailuresAndRegisteredUsers() {
        dsl.execute("drop function if exists administration.fail_write() cascade")
        userRepository.findByEmail(REGISTERED_EMAIL)?.let { userService.deleteAccount(it) }
    }

    @Test
    fun `should compare the password of a login without holding a connection`() {

        authenticateAnonymously()
        passwordHashProbe.reset()

        postLogin(User.ADMIN_USERNAME, ADMIN_PASSWORD, "203.0.113.60").expectStatus().isOk
        postLogin(User.ADMIN_USERNAME, "wrong-password", "203.0.113.61").expectStatus().isUnauthorized
        postLogin("ghost@webbudget.com.br", "any-password", "203.0.113.62").expectStatus().isUnauthorized

        assertHashedWithoutConnection()
    }

    @Test
    fun `should hash the passwords of a change of the own password without holding a connection`() {

        createLoginUser(EMAIL, TEST_PASSWORD, "REGISTRATION")
        authenticateAs(EMAIL, TEST_PASSWORD)
        passwordHashProbe.reset()

        changeOwnPassword().expectStatus().isNoContent

        assertHashedWithoutConnection()
    }

    @Test
    fun `should hash the password of a registration without holding a connection`() {

        authenticateAnonymously()
        passwordHashProbe.reset()

        register(REGISTERED_EMAIL, "203.0.113.63").expectStatus().isCreated
        register(User.ADMIN_USERNAME, "203.0.113.64").expectStatus().isCreated

        assertHashedWithoutConnection()
    }

    @Test
    fun `should hash the passwords set by an administrator and by a recovery without holding a connection`() {

        passwordHashProbe.reset()

        val user = createLoginUser(EMAIL, TEST_PASSWORD, "REGISTRATION")
        userService.resetPassword(userRepository.findByExternalId(user.externalId!!)!!, NEW_PASSWORD)

        recoverPasswordService.registerRecoveryAttempt(EMAIL, "203.0.113.65")
        val token = passwordRecoverAttemptRepository.findByUserEmail(EMAIL).first().token
        recoverPasswordService.recover(NEW_PASSWORD, token, EMAIL)

        assertHashedWithoutConnection()
    }

    @Test
    fun `should keep the old password when the recovery token cannot be marked as used`() {

        val user = createLoginUser(EMAIL, TEST_PASSWORD, "REGISTRATION")
        recoverPasswordService.registerRecoveryAttempt(EMAIL, "203.0.113.66")
        val token = passwordRecoverAttemptRepository.findByUserEmail(EMAIL).first().token

        failWritesOn("update", "password_recover_attempts")

        assertThatThrownBy { recoverPasswordService.recover(NEW_PASSWORD, token, EMAIL) }
            .hasMessageContaining("forced failure")

        val unchanged = userRepository.findByExternalId(user.externalId!!)!!

        assertThat(unchanged.password).isEqualTo(user.password)
        assertThat(unchanged.credentialsVersion).isEqualTo(user.credentialsVersion)
    }

    @Test
    fun `should not keep an account whose roles could not be granted`() {

        failWritesOn("insert", "grants")

        assertThatThrownBy { createLoginUser(EMAIL, TEST_PASSWORD, "REGISTRATION") }
            .hasMessageContaining("forced failure")

        assertThat(userRepository.existsByEmail(EMAIL)).isFalse()
    }

    private fun failWritesOn(operation: String, table: String) {
        dsl.execute(
            "create function administration.fail_write() returns trigger language plpgsql " +
                "as 'begin raise exception ''forced failure''; end'"
        )
        dsl.execute(
            "create trigger fail_write before $operation on administration.$table " +
                "for each row execute function administration.fail_write()"
        )
    }

    private fun assertHashedWithoutConnection() {
        assertThat(passwordHashProbe.hashes()).isPositive()
        assertThat(passwordHashProbe.hashesHoldingAConnection()).isZero()
    }

    private fun postLogin(email: String, password: String, address: String) = restTestClient.post()
        .uri("/private/v1/auth/login")
        .header("X-Forwarded-For", address)
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"email": "$email", "password": "$password"}""")
        .exchange()

    private fun changeOwnPassword() = restTestClient.patch()
        .uri("/private/v1/auth/password")
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"currentPassword": "$TEST_PASSWORD", "newPassword": "$NEW_PASSWORD"}""")
        .exchange()

    private fun register(email: String, address: String) = restTestClient.post()
        .uri("/private/v1/auth/register")
        .header("X-Forwarded-For", address)
        .contentType(MediaType.APPLICATION_JSON)
        .body("""{"name": "New user", "email": "$email", "password": "$NEW_PASSWORD"}""")
        .exchange()

    companion object {
        private const val EMAIL = "hash-transaction@webbudget.com.br"
        private const val REGISTERED_EMAIL = "hash-registration@webbudget.com.br"
        private const val NEW_PASSWORD = "another-password"
    }
}
