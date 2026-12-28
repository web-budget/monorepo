package br.com.webbudget.server

import br.com.webbudget.server.domain.exceptions.ServerBusyException
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.config.BeanPostProcessor
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.jdbc.datasource.ConnectionHolder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean

class PasswordHashProbe {

    private val connectionHeldOnHash = ConcurrentLinkedQueue<Boolean>()

    private val refusingNextHash = AtomicBoolean(false)

    fun refuseNextHash() = refusingNextHash.set(true)

    fun observe() {

        if (refusingNextHash.getAndSet(false)) {
            throw ServerBusyException()
        }

        connectionHeldOnHash.add(TransactionSynchronizationManager.getResourceMap().values.any { it is ConnectionHolder })
    }

    fun reset() {
        refusingNextHash.set(false)
        connectionHeldOnHash.clear()
    }

    fun hashes(): Int = connectionHeldOnHash.size

    fun hashesHoldingAConnection(): Int = connectionHeldOnHash.count { held -> held }
}

private class ProbedPasswordEncoder(
    private val delegate: PasswordEncoder,
    private val probe: ObjectProvider<PasswordHashProbe>
) : PasswordEncoder {

    override fun encode(rawPassword: CharSequence?): String? {
        probe.getObject().observe()
        return delegate.encode(rawPassword)
    }

    override fun matches(rawPassword: CharSequence?, encodedPassword: String?): Boolean {
        probe.getObject().observe()
        return delegate.matches(rawPassword, encodedPassword)
    }
}

@TestConfiguration(proxyBeanMethods = false)
class PasswordHashProbeConfiguration {

    @Bean
    fun passwordHashProbe(): PasswordHashProbe = PasswordHashProbe()

    companion object {

        @Bean
        @JvmStatic
        fun probedPasswordEncoder(probe: ObjectProvider<PasswordHashProbe>): BeanPostProcessor = object : BeanPostProcessor {

            override fun postProcessAfterInitialization(bean: Any, beanName: String): Any =
                if (bean is PasswordEncoder) ProbedPasswordEncoder(bean, probe) else bean
        }
    }
}
