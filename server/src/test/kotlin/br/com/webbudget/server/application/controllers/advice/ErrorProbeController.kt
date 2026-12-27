package br.com.webbudget.server.application.controllers.advice

import br.com.webbudget.server.domain.exceptions.ApplicationException
import br.com.webbudget.server.domain.exceptions.DomainException
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import org.springframework.dao.CannotAcquireLockException
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.dao.InvalidDataAccessApiUsageException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.sql.SQLException

@RestController
@RequestMapping("/error-probe")
class ErrorProbeController {

    @GetMapping("/domain")
    fun domain(): ResponseEntity<Void> =
        throw DomainException("Domain rule broken", "some-rule", mapOf("field" to "value"))

    @GetMapping("/conflict")
    fun conflict(): ResponseEntity<Void> = throw DomainException.conflict(mapOf("field" to "value"))

    @GetMapping("/application")
    fun application(): ResponseEntity<Void> =
        throw ApplicationException("gone-for-good", HttpStatus.GONE, "Gone for good")

    @GetMapping("/illegal-argument")
    fun illegalArgument(): ResponseEntity<Void> = throw IllegalArgumentException("secret internal detail")

    @GetMapping("/data-integrity")
    fun dataIntegrity(): ResponseEntity<Void> =
        throw DataIntegrityViolationException("fk_secret_constraint", SQLException("fk_secret_constraint", "23503"))

    @GetMapping("/duplicated-record")
    fun duplicatedRecord(): ResponseEntity<Void> =
        throw DataIntegrityViolationException("uk_secret_constraint", SQLException("uk_secret_constraint", "23505"))

    @GetMapping("/value-too-long")
    fun valueTooLong(): ResponseEntity<Void> =
        throw DataIntegrityViolationException("secret column", SQLException("secret column", "22001"))

    @GetMapping("/data-integrity-without-sql-cause")
    fun dataIntegrityWithoutSqlCause(): ResponseEntity<Void> =
        throw DataIntegrityViolationException("secret constraint")

    @GetMapping("/data-access")
    fun dataAccess(): ResponseEntity<Void> = throw InvalidDataAccessApiUsageException("secret query")

    @GetMapping("/deadlock")
    fun deadlock(): ResponseEntity<Void> =
        throw CannotAcquireLockException("secret deadlock")

    @GetMapping("/unexpected")
    fun unexpected(): ResponseEntity<Void> = throw IllegalStateException("secret internal detail")

    @GetMapping("/required-parameter")
    fun requiredParameter(@RequestParam name: String): ResponseEntity<Void> = ResponseEntity.ok().build()

    @GetMapping("/missing-path-variable")
    fun missingPathVariable(@PathVariable missing: String): ResponseEntity<Void> = ResponseEntity.ok().build()

    @PostMapping("/validation")
    fun validation(@RequestBody @Valid probe: Probe): ResponseEntity<Void> = ResponseEntity.ok().build()

    data class Probe(
        @field:NotBlank(message = "is-null-or-blank")
        val name: String?
    )
}
