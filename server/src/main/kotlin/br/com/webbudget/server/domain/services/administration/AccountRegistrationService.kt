package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.domain.entities.administration.Language
import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.entities.administration.UserStatus
import br.com.webbudget.server.domain.exceptions.ServerBusyException
import br.com.webbudget.server.infrastructure.config.security.RegistrationAttemptLimiter
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import io.github.oshai.kotlinlogging.KotlinLogging
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service

private val logger = KotlinLogging.logger {}

@Service
class AccountRegistrationService(
    private val userService: UserService,
    private val userRepository: UserRepository,
    private val passwordEncoder: PasswordEncoder,
    private val registrationAttemptLimiter: RegistrationAttemptLimiter
) {

    fun register(name: String, email: String, password: String, language: Language, clientIp: String) {

        registrationAttemptLimiter.reserve(clientIp).use { attempt ->

            var busy = false

            try {
                createUnlessRegistered(name, email, password, language)
            } catch (exception: ServerBusyException) {
                busy = true
                throw exception
            } finally {
                if (!busy) {
                    attempt.fail()
                }
            }
        }
    }

    private fun createUnlessRegistered(name: String, email: String, password: String, language: Language) {

        if (userRepository.existsByEmail(email)) {
            logger.info { "Registration attempted for an e-mail that is already registered, ignoring it" }
            passwordEncoder.encode(password)
            return
        }

        val user = User(
            active = false,
            name = name,
            email = email,
            password = password,
            defaultLanguage = language,
            status = UserStatus.PENDING
        )

        userService.createAccount(user, emptyList(), notifyAccountCreated = true)
    }
}
