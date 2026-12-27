package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.domain.entities.administration.Language
import br.com.webbudget.server.domain.security.CurrentUser
import br.com.webbudget.server.domain.security.CurrentUserProvider
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional(readOnly = true)
class ProfileService(
    private val userRepository: UserRepository,
    private val currentUserProvider: CurrentUserProvider
) {

    @Transactional
    fun changeDueDateNotices(enabled: Boolean): CurrentUser {

        userRepository.updateDueDateNotices(currentUserProvider.getSessionUser().id, enabled)

        return currentUserProvider.getSessionUser()
    }

    @Transactional
    fun changeName(name: String): CurrentUser {

        userRepository.updateName(currentUserProvider.getSessionUser().id, name.trim())

        return currentUserProvider.getSessionUser()
    }

    @Transactional
    fun changeLanguage(language: Language): CurrentUser {

        userRepository.updateDefaultLanguage(currentUserProvider.getSessionUser().id, language)

        return currentUserProvider.getSessionUser()
    }
}
