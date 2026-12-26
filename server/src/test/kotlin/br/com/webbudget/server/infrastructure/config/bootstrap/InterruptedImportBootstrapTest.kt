package br.com.webbudget.server.infrastructure.config.bootstrap

import br.com.webbudget.server.application.controllers.financial.IMPORTS_URL
import br.com.webbudget.server.application.controllers.financial.ImportTestSupport
import br.com.webbudget.server.application.controllers.financial.OTHER_CARD
import br.com.webbudget.server.application.controllers.financial.PROCESSING_IMPORT
import br.com.webbudget.server.jooq.financial.tables.references.IMPORTS
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.jdbc.Sql
import org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD
import java.util.UUID

@Sql(
    "/sql/financial/clear-tables.sql",
    "/sql/financial/create-registration-data.sql",
    "/sql/financial/create-invoices.sql",
    "/sql/financial/create-card-purchases.sql",
    "/sql/financial/create-imports.sql"
)
@Sql("/sql/financial/clear-tables.sql", executionPhase = AFTER_TEST_METHOD)
class InterruptedImportBootstrapTest : ImportTestSupport() {

    @Autowired
    private lateinit var interruptedImportBootstrap: InterruptedImportBootstrap

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should fail the imports left processing and free the destination and the period`() {

        attempt("card-statement.ofx", card = OTHER_CARD).isConflict("import-draft-already-exists")

        val others = otherImports()

        interruptedImportBootstrap.afterSingletonsInstantiated()

        restTestClient.get().uri("$IMPORTS_URL/$PROCESSING_IMPORT").exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.status").isEqualTo("FAILED")
            .jsonPath("$.error").isEqualTo("import-processing-failed")
            .jsonPath("$.lastUpdate").isNotEmpty

        assertThat(otherImports()).isEqualTo(others)

        upload("card-statement.ofx", card = OTHER_CARD)
    }

    private fun otherImports() = dsl.selectFrom(IMPORTS)
        .where(IMPORTS.EXTERNAL_ID.ne(UUID.fromString(PROCESSING_IMPORT)))
        .orderBy(IMPORTS.ID)
        .fetch()
        .map { it.intoList() }
}
