package br.com.webbudget.server.infrastructure.config.security

import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.exceptions.DemoModeProtectedAccountException
import br.com.webbudget.server.domain.exceptions.DemoModeRestrictedException
import org.springframework.stereotype.Component

@Component
class DemoModeGuard(
    private val demoModeProperties: DemoModeProperties
) {

    fun isDemoMode(): Boolean = demoModeProperties.enabled

    fun assertNotDemoMode() {
        if (isDemoMode()) {
            throw DemoModeRestrictedException()
        }
    }

    fun assertNotProtectedAccount(email: String) {
        if (isDemoMode() && email.equals(User.ADMIN_USERNAME, ignoreCase = true)) {
            throw DemoModeProtectedAccountException()
        }
    }
}
