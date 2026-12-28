package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.BaseContextTest
import br.com.webbudget.server.domain.entities.administration.PasswordRecoverAttempt
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.infrastructure.repository.administration.PasswordRecoverAttemptRepository
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.jooq.administration.tables.references.PASSWORD_RECOVER_ATTEMPTS
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import br.com.webbudget.server.utilities.findByUserEmail
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.test.context.jdbc.Sql
import java.time.LocalDateTime
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@Sql("/sql/administration/clear-tables.sql", "/sql/administration/create-user.sql")
class RecoverPasswordServiceTest : BaseContextTest() {

    override val checksMail = true

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var passwordEncoder: PasswordEncoder

    @Autowired
    private lateinit var recoverPasswordService: RecoverPasswordService

    @Autowired
    private lateinit var passwordRecoverAttemptRepository: PasswordRecoverAttemptRepository

    @Autowired
    private lateinit var dsl: DSLContext

    @ParameterizedTest
    @CsvSource(
        "other-user@webbudget.com.br, Reset your webBudget password",
        "user@webbudget.com.br, Redefina sua senha do webBudget"
    )
    fun `should send the recovery e-mail in the language of the user`(userEmail: String, expectedSubject: String) {

        recoverPasswordService.registerRecoveryAttempt(userEmail, CLIENT_IP)

        val message = greenMail.receivedMessages.single()

        assertThat(message.subject).isEqualTo(expectedSubject)
        assertThat(message.allRecipients.map { it.toString() }).containsExactly(userEmail)
        assertThat(passwordRecoverAttemptRepository.findByUserEmail(userEmail)).hasSize(1)
    }

    @Test
    fun `should ignore the request for an unknown account`() {

        recoverPasswordService.registerRecoveryAttempt("unknown@webbudget.com.br", CLIENT_IP)

        assertThat(greenMail.receivedMessages).isEmpty()
    }

    @Test
    fun `should not record nor send a second recovery within the minimum interval`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)

        assertThat(greenMail.receivedMessages).hasSize(1)
        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br")).hasSize(1)
    }

    @Test
    fun `should record a single recovery when parallel requests hit the same account`() {

        val threads = 8
        val ready = CountDownLatch(threads)
        val start = CountDownLatch(1)
        val executor = Executors.newFixedThreadPool(threads)

        try {
            val futures = (1..threads).map {
                executor.submit {
                    ready.countDown()
                    start.await()
                    recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
                }
            }

            ready.await()
            start.countDown()
            futures.forEach { it.get(30, TimeUnit.SECONDS) }
        } finally {
            executor.shutdownNow()
        }

        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br")).hasSize(1)
        assertThat(greenMail.receivedMessages).hasSize(1)
    }

    @Test
    fun `should send a new recovery when the last one is older than the minimum interval`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()

        dsl.update(PASSWORD_RECOVER_ATTEMPTS)
            .set(PASSWORD_RECOVER_ATTEMPTS.CREATED_ON, LocalDateTime.now().minusMinutes(6))
            .where(PASSWORD_RECOVER_ATTEMPTS.ID.eq(attempt.id))
            .execute()

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)

        assertThat(greenMail.receivedMessages).hasSize(2)
        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br")).hasSize(2)
    }

    @Test
    fun `should send a new recovery when the last one was already used`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()
        recoverPasswordService.recover("n3w-s3cr3t", attempt.token, "user@webbudget.com.br")

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)

        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br")).hasSize(2)
    }

    @Test
    fun `should neither record nor send a recovery for a google account`() {

        dsl.update(USERS).set(USERS.AUTH_PROVIDER, "GOOGLE").where(USERS.EMAIL.eq("user@webbudget.com.br")).execute()

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)

        assertThat(greenMail.receivedMessages).isEmpty()
        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br")).isEmpty()
    }

    @Test
    fun `should refuse the token of an account that became a google account`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()

        dsl.update(USERS).set(USERS.AUTH_PROVIDER, "GOOGLE").where(USERS.EMAIL.eq("user@webbudget.com.br")).execute()

        assertThatThrownBy { recoverPasswordService.recover("n3w-s3cr3t", attempt.token, "user@webbudget.com.br") }
            .isInstanceOf(DomainException::class.java)
            .extracting { (it as DomainException).error }
            .isEqualTo("invalid-token")
    }

    @ParameterizedTest
    @ValueSource(strings = ["admin@webbudget.com.br", "Admin@WebBudget.com.br", "ADMIN@WEBBUDGET.COM.BR", " admin@webbudget.com.br "])
    fun `should neither record nor send a recovery for the main admin`(email: String) {

        recoverPasswordService.registerRecoveryAttempt(email, CLIENT_IP)

        assertThat(greenMail.receivedMessages).isEmpty()
        assertThat(passwordRecoverAttemptRepository.findByUserEmail(User.ADMIN_USERNAME)).isEmpty()
    }

    @Test
    fun `should refuse a token planted for the main admin and keep the password`() {

        val admin = userRepository.findByEmail(User.ADMIN_USERNAME)!!
        val passwordBefore = admin.password
        val attempt = passwordRecoverAttemptRepository.insert(PasswordRecoverAttempt(UUID.randomUUID(), admin))

        assertThatThrownBy { recoverPasswordService.recover("n3w-s3cr3t", attempt.token, User.ADMIN_USERNAME) }
            .isInstanceOf(DomainException::class.java)
            .extracting { (it as DomainException).error }
            .isEqualTo("invalid-token")

        assertThat(userRepository.findByEmail(User.ADMIN_USERNAME)!!.password).isEqualTo(passwordBefore)
        assertThat(passwordRecoverAttemptRepository.findByUserEmail(User.ADMIN_USERNAME).single().used).isFalse()
        assertThat(greenMail.receivedMessages).isEmpty()
    }

    @Test
    fun `should recover the password and mark the attempt as used`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()

        recoverPasswordService.recover("n3w-s3cr3t", attempt.token, "user@webbudget.com.br")

        val user = userRepository.findByEmail("user@webbudget.com.br")!!

        assertThat(passwordEncoder.matches("n3w-s3cr3t", user.password)).isTrue()
        assertThat(passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single().used).isTrue()
    }

    @Test
    fun `should fail when the token was already used`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()

        recoverPasswordService.recover("n3w-s3cr3t", attempt.token, "user@webbudget.com.br")

        assertThatThrownBy { recoverPasswordService.recover("other", attempt.token, "user@webbudget.com.br") }
            .isInstanceOf(DomainException::class.java)
    }

    @Test
    fun `should fail for an unknown token`() {

        assertThatThrownBy { recoverPasswordService.recover("secret", UUID.randomUUID(), "user@webbudget.com.br") }
            .isInstanceOf(DomainException::class.java)
    }

    @Test
    fun `should fail when the token is expired`() {

        recoverPasswordService.registerRecoveryAttempt("user@webbudget.com.br", CLIENT_IP)
        val attempt = passwordRecoverAttemptRepository.findByUserEmail("user@webbudget.com.br").single()

        passwordRecoverAttemptRepository.update(attempt.apply { validity = LocalDateTime.now().minusMinutes(1) })

        assertThatThrownBy { recoverPasswordService.recover("secret", attempt.token, "user@webbudget.com.br") }
            .isInstanceOf(DomainException::class.java)
    }

    companion object {
        private const val CLIENT_IP = "203.0.113.50"
    }
}
