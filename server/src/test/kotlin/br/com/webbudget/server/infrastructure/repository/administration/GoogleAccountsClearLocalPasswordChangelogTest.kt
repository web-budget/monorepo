package br.com.webbudget.server.infrastructure.repository.administration

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.jooq.administration.tables.references.USERS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import javax.xml.parsers.DocumentBuilderFactory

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

    @Test
    fun `should have applied the changeset through the master changelog`() {

        val applied = dsl.fetchCount(
            DSL.table(DSL.name("database_changelog")),
            DSL.field(DSL.name("id")).eq("05-1000-1")
                .and(DSL.field(DSL.name("author")).eq("claude@code.com"))
                .and(DSL.field(DSL.name("exectype")).eq("EXECUTED"))
        )

        assertThat(applied).isEqualTo(1)
    }

    private fun changesetSql(): String {

        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(javaClass.getResourceAsStream("/$CHANGELOG"))

        val changeSet = document.getElementsByTagName("changeSet").let { changeSets ->
            (0 until changeSets.length).map { changeSets.item(it) }
                .first { it.attributes.getNamedItem("id").nodeValue == "05-1000-1" }
        }

        return (0 until changeSet.childNodes.length).map { changeSet.childNodes.item(it) }
            .first { it.nodeName == "sql" }
            .textContent
            .trim()
    }

    private companion object {
        const val GOOGLE_EMAIL = "user@webbudget.com.br"
        const val LOCAL_EMAIL = "other-user@webbudget.com.br"
        const val CHANGELOG = "db/changelog/changes/2026/12/05-1000-google-accounts-clear-local-password.xml"
    }
}
