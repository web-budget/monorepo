package br.com.webbudget.server

import br.com.webbudget.server.domain.entities.administration.Language
import br.com.webbudget.server.domain.entities.administration.MailSecurity
import br.com.webbudget.server.domain.entities.administration.MailSettings
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.services.administration.MailSettingsService
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.jooq.administration.tables.references.MAIL_SETTINGS
import com.icegreen.greenmail.util.GreenMail
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.context.annotation.Import
import org.springframework.test.context.ActiveProfiles

@AutoConfigureRestTestClient
@ActiveProfiles("test")
@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(
    TestcontainersConfiguration::class,
    MailTestConfiguration::class,
    RestClientTestConfiguration::class,
    QueryCounterConfiguration::class,
    PasswordHashProbeConfiguration::class,
    GravatarTestConfiguration::class
)
abstract class BaseContextTest {

    @Autowired
    private lateinit var mailServer: GreenMail

    @Autowired
    protected lateinit var queryCounter: QueryCounter

    @Autowired
    private lateinit var accountService: UserService

    @Autowired
    private lateinit var accountRepository: UserRepository

    @Autowired
    private lateinit var mailSettingsService: MailSettingsService

    @Autowired
    private lateinit var dsl: DSLContext

    private val createdUserEmails = mutableListOf<String>()

    protected open val checksMail: Boolean = false

    protected val greenMail: GreenMail
        get() {
            check(checksMail) { "${javaClass.simpleName} must override checksMail to use the mail server" }
            return mailServer
        }

    @BeforeEach
    fun setUpContext() {
        queryCounter.reset()
        loginBeforeEach()
        mailServer.purgeEmailFromAllMailboxes()
        if (checksMail) saveGreenMailSettings()
    }

    protected open fun loginBeforeEach() = Unit

    protected open fun saveGreenMailSettings() {

        val server = MailSettings(
            host = "127.0.0.1",
            port = greenMail.smtp.port,
            security = MailSecurity.NONE,
            username = MailTestConfiguration.MAIL_USER,
            fromAddress = MAIL_FROM_ADDRESS,
            replyToAddress = MAIL_FROM_ADDRESS
        )

        mailSettingsService.update(server, MailTestConfiguration.MAIL_PASSWORD)
        mailSettingsService.updateEnabled(true)
    }

    protected fun clearMailSettings() {
        dsl.update(MAIL_SETTINGS)
            .set(MAIL_SETTINGS.ENABLED, false)
            .setNull(MAIL_SETTINGS.HOST)
            .setNull(MAIL_SETTINGS.PORT)
            .set(MAIL_SETTINGS.SECURITY, MailSecurity.STARTTLS.name)
            .setNull(MAIL_SETTINGS.USERNAME)
            .setNull(MAIL_SETTINGS.PASSWORD_CIPHERTEXT)
            .setNull(MAIL_SETTINGS.FROM_ADDRESS)
            .setNull(MAIL_SETTINGS.FROM_NAME)
            .setNull(MAIL_SETTINGS.REPLY_TO_ADDRESS)
            .where(MAIL_SETTINGS.ID.eq(1))
            .execute()
    }

    @AfterEach
    fun cleanUpContext() {
        if (checksMail) clearMailSettings()
        createdUserEmails.mapNotNull { accountRepository.findByEmail(it) }.forEach { accountService.deleteAccount(it) }
        createdUserEmails.clear()
    }

    protected fun createLoginUser(
        email: String,
        password: String = TEST_PASSWORD,
        vararg roles: String,
        active: Boolean = true
    ): User {

        val user = User(
            active = active,
            name = "Test user",
            email = email,
            password = password,
            defaultLanguage = Language.PT_BR
        )

        accountService.createAccount(user, roles.toList())
        createdUserEmails.add(email)

        return accountRepository.findByEmail(email)!!
    }

    companion object {
        const val OBJECT_NOT_FOUND_ERROR = "Invalid state, object not found"
        const val ADMIN_PASSWORD = "test-admin-password"
        const val TEST_PASSWORD = "test-user-password"
        const val MAIL_FROM_ADDRESS = "noreply@webbudget.com.br"
    }
}
