package br.com.webbudget.server.application.controllers.administration

import br.com.webbudget.server.application.mappers.administration.UserMapper
import br.com.webbudget.server.application.payloads.administration.PasswordChangeForm
import br.com.webbudget.server.application.payloads.ErrorCodes.IS_EMPTY
import br.com.webbudget.server.application.payloads.administration.UserApproveForm
import br.com.webbudget.server.application.payloads.administration.UserCountsView
import br.com.webbudget.server.application.payloads.administration.UserCreateForm
import br.com.webbudget.server.application.payloads.administration.UserFilter
import br.com.webbudget.server.application.payloads.administration.UserUpdateForm
import br.com.webbudget.server.application.payloads.administration.UserView
import br.com.webbudget.server.domain.entities.administration.Role
import br.com.webbudget.server.domain.entities.administration.UserStatus
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.exceptions.ErrorCodes.FIELD_VALIDATION_FAILED
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.domain.services.administration.UserService
import br.com.webbudget.server.infrastructure.config.security.RequiresRole
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import br.com.webbudget.server.infrastructure.repository.map
import jakarta.validation.Valid
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.support.ServletUriComponentsBuilder
import java.util.UUID

@RestController
@RequiresRole(Role.ADMINISTRATION)
@RequestMapping("/administration/users")
class UserController(
    private val userMapper: UserMapper,
    private val userService: UserService,
    private val userRepository: UserRepository
) {

    @GetMapping
    fun get(filter: UserFilter, pageable: Pageable): ResponseEntity<PagedModel<UserView>> =
        userRepository.findAll(filter.filter, filter.status?.value, filter.userStatus, pageable)
            .map { userMapper.mapToView(it) }
            .let { ResponseEntity.ok(it) }

    @GetMapping("/counts")
    fun getCounts(filter: UserFilter): ResponseEntity<UserCountsView> {

        val counts = userRepository.countByStatus(filter.filter, filter.status?.value)

        return ResponseEntity.ok(
            UserCountsView(
                pending = counts[UserStatus.PENDING] ?: 0,
                approved = counts[UserStatus.APPROVED] ?: 0,
                blocked = counts[UserStatus.BLOCKED] ?: 0,
                total = counts.values.sum()
            )
        )
    }

    @GetMapping("/{id}")
    fun getById(@PathVariable id: UUID): ResponseEntity<UserView> = userRepository.findByExternalId(id)
        ?.let { userMapper.mapToView(it) }
        ?.let { ResponseEntity.ok(it) }
        ?: throw ResourceNotFoundException()

    @PostMapping
    fun create(@RequestBody @Valid form: UserCreateForm): ResponseEntity<Void> {

        val toCreate = userMapper.mapToDomain(form)
        val created = userService.createAccount(toCreate, form.roles, form.sendActivationEmail)

        val location = ServletUriComponentsBuilder.fromCurrentRequest()
            .path("/{id}")
            .buildAndExpand(created)
            .toUri()

        return ResponseEntity.created(location).build()
    }

    @PutMapping("/{id}")
    fun update(@PathVariable id: UUID, @RequestBody @Valid form: UserUpdateForm): ResponseEntity<UserView> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userMapper.mapToDomain(form, user)
        val updated = userService.updateAccount(user, form.roles!!)

        return ResponseEntity.ok(userMapper.mapToView(updated))
    }

    @PatchMapping("/{id}/update-password")
    fun updatePassword(@PathVariable id: UUID, @RequestBody @Valid form: PasswordChangeForm): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userService.resetPassword(user, form.password)

        return ResponseEntity.ok().build()
    }

    @PatchMapping("/{id}/approve")
    fun approve(
        @PathVariable id: UUID,
        @RequestBody(required = false) form: UserApproveForm?
    ): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        val roles = form?.roles.orEmpty().map { it.orEmpty() }

        if (roles.isEmpty()) {
            throw DomainException(
                "At least one role is required to approve an account",
                FIELD_VALIDATION_FAILED,
                mapOf("roles" to IS_EMPTY)
            )
        }

        userService.approve(user, roles)

        return ResponseEntity.ok().build()
    }

    @PatchMapping("/{id}/totp-reset")
    fun resetTotp(@PathVariable id: UUID): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userService.resetTotp(user)

        return ResponseEntity.ok().build()
    }

    @PatchMapping("/{id}/block")
    fun block(@PathVariable id: UUID): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userService.block(user)

        return ResponseEntity.ok().build()
    }

    @PatchMapping("/{id}/unblock")
    fun unblock(@PathVariable id: UUID): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userService.unblock(user)

        return ResponseEntity.ok().build()
    }

    @DeleteMapping("/{id}")
    fun delete(@PathVariable id: UUID): ResponseEntity<Void> {

        val user = userRepository.findByExternalId(id)
            ?: throw ResourceNotFoundException()

        userService.deleteAccount(user)

        return ResponseEntity.ok().build()
    }
}
