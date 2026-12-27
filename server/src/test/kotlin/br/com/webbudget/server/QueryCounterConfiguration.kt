package br.com.webbudget.server

import org.jooq.ExecuteContext
import org.jooq.ExecuteListener
import org.jooq.ExecuteListenerProvider
import org.jooq.impl.DefaultExecuteListenerProvider
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import java.util.concurrent.ConcurrentLinkedQueue

class QueryCounter : ExecuteListener {

    private val statements = ConcurrentLinkedQueue<String>()

    override fun executeStart(context: ExecuteContext) {
        context.sql()?.let { statements.add(it.lowercase()) }
    }

    fun reset() = statements.clear()

    fun selects(): Int = statements.count { statement -> statement.startsWith("select") }

    fun total(): Int = statements.size

    fun selectsOn(table: String): Int = statements.count { statement ->
        statement.startsWith("select") && statement.contains("from \"financial\".\"$table\"")
    }

    fun updatesOn(table: String): Int = statements.count { statement ->
        statement.startsWith("update \"financial\".\"$table\"")
    }

    fun insertsOn(table: String): Int = statements.count { statement ->
        statement.startsWith("insert into \"financial\".\"$table\"")
    }

    fun selectsOn(table: String, without: String): Int = statements.count { statement ->
        statement.startsWith("select") &&
            statement.contains("from \"financial\".\"$table\"") &&
            !statement.substringAfter(" where ", "").contains("\"$table\".\"$without\"")
    }
}

@TestConfiguration(proxyBeanMethods = false)
class QueryCounterConfiguration {

    @Bean
    fun queryCounter(): QueryCounter = QueryCounter()

    @Bean
    fun queryCounterListenerProvider(queryCounter: QueryCounter): ExecuteListenerProvider = DefaultExecuteListenerProvider(queryCounter)
}
