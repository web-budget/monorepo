package br.com.webbudget.server.infrastructure.repository.administration

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.io.ClassPathResource
import org.springframework.test.context.jdbc.Sql

@Sql("/sql/administration/clear-tables.sql", "/sql/administration/create-user.sql")
class GoogleAccountsClearLocalPasswordChangelogTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should clear the password of google accounts and end their sessions`() {

        dsl.update(USERS).set(USERS.AUTH_PROVIDER, "GOOGLE").where(USERS.EMAIL.eq(GOOGLE_EMAIL)).execute()

        dsl.execute(changesetSql())

        val google = dsl.selectFrom(USERS).where(USERS.EMAIL.eq(GOOGLE_EMAIL)).fetchSingle()
        val local = dsl.selectFrom(USERS).where(USERS.EMAIL.eq(LOCAL_EMAIL)).fetchSingle()

        assertThat(google.password).isNull()
        assertThat(google.credentialsVersion).isEqualTo(1)
        assertThat(local.password).isEqualTo("fixture-password-hash")
        assertThat(local.credentialsVersion).isEqualTo(0)
    }

    @Test
    fun `should not touch a google account that has no password`() {

        dsl.update(USERS)
            .set(USERS.AUTH_PROVIDER, "GOOGLE")
            .setNull(USERS.PASSWORD)
            .where(USERS.EMAIL.eq(GOOGLE_EMAIL))
            .execute()

        dsl.execute(changesetSql())

        val google = dsl.selectFrom(USERS).where(USERS.EMAIL.eq(GOOGLE_EMAIL)).fetchSingle()

        assertThat(google.credentialsVersion).isEqualTo(0)
    }

    private fun changesetSql(): String {

        val xml = ClassPathResource(CHANGELOG).inputStream.use { String(it.readAllBytes(), Charsets.UTF_8) }

        return Regex("<sql>(.*?)</sql>", RegexOption.DOT_MATCHES_ALL).find(xml)!!.groupValues[1].trim()
    }

    private companion object {
        const val GOOGLE_EMAIL = "user@webbudget.com.br"
        const val LOCAL_EMAIL = "other-user@webbudget.com.br"
        const val CHANGELOG = "db/changelog/changes/2026/12/05-1000-google-accounts-clear-local-password.xml"
    }
}
