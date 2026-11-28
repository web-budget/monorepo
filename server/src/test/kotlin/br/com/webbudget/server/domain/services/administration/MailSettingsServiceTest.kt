package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.administration.MailSecurity
import br.com.webbudget.server.domain.entities.administration.MailSettings
import br.com.webbudget.server.domain.mail.MailPasswordCipher
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD

@Sql("/sql/administration/clear-tables.sql")
@Sql("/sql/administration/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class MailSettingsServiceTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var mailSettingsService: MailSettingsService

    @Autowired
    private lateinit var mailPasswordCipher: MailPasswordCipher

    @BeforeEach
    fun resetMailSettings() {
        clearMailSettings()
    }

    private fun serverWith(username: String) =
        MailSettings(host = "smtp.example.com", port = 25, username = username, fromAddress = "a@example.com")

    @Test
    fun `should trim the texts and treat the empty optional ones as missing`() {

        val saved = mailSettingsService.update(
            MailSettings(
                host = "  smtp.example.com  ",
                port = 25,
                security = MailSecurity.NONE,
                username = "   ",
                fromAddress = " no-reply@example.com ",
                fromName = "",
                replyToAddress = "  "
            ),
            null
        )

        assertThat(saved.host).isEqualTo("smtp.example.com")
        assertThat(saved.security).isEqualTo(MailSecurity.NONE)
        assertThat(saved.username).isNull()
        assertThat(saved.fromAddress).isEqualTo("no-reply@example.com")
        assertThat(saved.fromName).isNull()
        assertThat(saved.replyToAddress).isNull()
        assertThat(saved.hasPassword()).isFalse()
        assertThat(saved.isConfigured()).isTrue()
    }

    @Test
    fun `should not replace the saved password with an empty one`() {

        val server = MailSettings(host = "smtp.example.com", port = 25, username = "mailer", fromAddress = "a@example.com")

        val first = mailSettingsService.update(server, "plain-password")
        val second = mailSettingsService.update(server, "")

        assertThat(second.passwordCiphertext).isEqualTo(first.passwordCiphertext)
    }

    @Test
    fun `should clear the saved password when the username changes without a new password`() {

        mailSettingsService.update(serverWith("avisos@example.com"), "plain-password")

        val saved = mailSettingsService.update(serverWith("contato@example.com"), null)

        assertThat(saved.username).isEqualTo("contato@example.com")
        assertThat(saved.hasPassword()).isFalse()
    }

    @Test
    fun `should save the new password when the username changes with one`() {

        mailSettingsService.update(serverWith("avisos@example.com"), "plain-password")

        val saved = mailSettingsService.update(serverWith("contato@example.com"), "new-password")

        assertThat(mailPasswordCipher.decrypt(saved.passwordCiphertext!!)).isEqualTo("new-password")
    }

    @Test
    fun `should keep the saved password when the username stays the same, ignoring case and spaces`() {

        val first = mailSettingsService.update(serverWith("avisos@example.com"), "plain-password")

        val second = mailSettingsService.update(serverWith("  AVISOS@example.com "), null)

        assertThat(second.username).isEqualTo("AVISOS@example.com")
        assertThat(second.passwordCiphertext).isEqualTo(first.passwordCiphertext)
    }

    @Test
    fun `should not encrypt a password when the username is removed`() {

        mailSettingsService.update(
            MailSettings(host = "smtp.example.com", port = 25, username = "mailer", fromAddress = "a@example.com"),
            "plain-password"
        )

        val saved = mailSettingsService.update(
            MailSettings(host = "smtp.example.com", port = 25, fromAddress = "a@example.com"),
            "another-password"
        )

        assertThat(saved.username).isNull()
        assertThat(saved.hasPassword()).isFalse()
    }
}
