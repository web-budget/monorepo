package br.com.webbudget.server.domain.services.administration

import br.com.webbudget.server.domain.entities.administration.User
import br.com.webbudget.server.domain.exceptions.InvalidTotpCodeException
import br.com.webbudget.server.domain.exceptions.TotpAlreadyEnabledException
import br.com.webbudget.server.infrastructure.config.security.AttemptKeys
import br.com.webbudget.server.infrastructure.config.security.IpAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.TotpAccountAttemptLimiter
import br.com.webbudget.server.infrastructure.config.security.TotpAttemptLimiter
import br.com.webbudget.server.infrastructure.repository.administration.UserRepository
import dev.samstevens.totp.code.CodeVerifier
import dev.samstevens.totp.code.DefaultCodeGenerator
import dev.samstevens.totp.code.DefaultCodeVerifier
import dev.samstevens.totp.code.HashingAlgorithm
import dev.samstevens.totp.qr.QrData
import dev.samstevens.totp.qr.QrGenerator
import dev.samstevens.totp.qr.ZxingPngQrGenerator
import dev.samstevens.totp.secret.DefaultSecretGenerator
import dev.samstevens.totp.secret.SecretGenerator
import dev.samstevens.totp.time.SystemTimeProvider
import dev.samstevens.totp.util.Utils.getDataUriForImage
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional(readOnly = true)
class TotpService(
    private val userRepository: UserRepository,
    private val ipAttemptLimiter: IpAttemptLimiter,
    private val totpAttemptLimiter: TotpAttemptLimiter,
    private val totpAccountAttemptLimiter: TotpAccountAttemptLimiter
) {

    private val secretGenerator: SecretGenerator = DefaultSecretGenerator()
    private val codeVerifier: CodeVerifier = DefaultCodeVerifier(DefaultCodeGenerator(), SystemTimeProvider())
    private val qrGenerator: QrGenerator = ZxingPngQrGenerator()

    fun generateSecret(): String = secretGenerator.generate()

    @Transactional
    fun enroll(user: User): TotpEnrollment {

        if (user.totpEnabled) {
            throw TotpAlreadyEnabledException()
        }

        val secret = generateSecret()

        userRepository.updateTotpSecret(user.id!!, secret)

        return TotpEnrollment(secret, qrCodeDataUri(user.email, secret))
    }

    @Transactional
    fun confirmEnrollment(user: User, code: String, clientIp: String) {

        if (user.totpEnabled) {
            throw TotpAlreadyEnabledException()
        }

        val secret = verify(user, code, clientIp)

        if (!userRepository.enableTotp(user.id!!, secret)) {
            throw TotpAlreadyEnabledException()
        }
    }

    fun verify(user: User, code: String, clientIp: String): String {

        val attemptKey = AttemptKeys.of(user.email, clientIp)
        val accountKey = requireNotNull(user.externalId).toString()

        totpAttemptLimiter.checkNotLocked(attemptKey)
        totpAccountAttemptLimiter.acquire(accountKey)

        var resolved = false

        try {

            ipAttemptLimiter.reserve(clientIp).use { addressAttempt ->

                val secret = userRepository.findTotpSecret(user.id!!)

                if (secret == null || !isCodeValid(secret, code)) {
                    totpAccountAttemptLimiter.recordFailure(accountKey)
                    resolved = true
                    totpAttemptLimiter.recordFailure(attemptKey)
                    addressAttempt.fail()
                    throw InvalidTotpCodeException()
                }

                totpAccountAttemptLimiter.recordSuccess(accountKey)
                resolved = true
                totpAttemptLimiter.recordSuccess(attemptKey)

                return secret
            }
        } finally {
            if (!resolved) {
                totpAccountAttemptLimiter.release(accountKey)
            }
        }
    }

    private fun isCodeValid(secret: String, code: String): Boolean = codeVerifier.isValidCode(secret, code)

    private fun qrCodeDataUri(email: String, secret: String): String {

        val data = QrData.Builder()
            .label(email)
            .secret(secret)
            .issuer(ISSUER)
            .algorithm(HashingAlgorithm.SHA1)
            .digits(DIGITS)
            .period(PERIOD_IN_SECONDS)
            .build()

        return getDataUriForImage(qrGenerator.generate(data), qrGenerator.imageMimeType)
    }

    companion object {
        private const val ISSUER = "webBudget"
        private const val DIGITS = 6
        private const val PERIOD_IN_SECONDS = 30
    }
}

data class TotpEnrollment(
    val secretKey: String,
    val qrCodeDataUri: String
)
