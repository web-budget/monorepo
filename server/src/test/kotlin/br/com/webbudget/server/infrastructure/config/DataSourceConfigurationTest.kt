package br.com.webbudget.server.infrastructure.config

import br.com.webbudget.server.BaseContextTest
import com.zaxxer.hikari.HikariDataSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import javax.sql.DataSource

class DataSourceConfigurationTest : BaseContextTest() {

    @Autowired
    private lateinit var dataSource: DataSource

    @Test
    fun `should rewrite batched inserts whatever builds the database url`() {

        val properties = dataSource.unwrap(HikariDataSource::class.java).dataSourceProperties

        assertThat(properties["reWriteBatchedInserts"].toString()).isEqualTo("true")
    }
}
