package br.com.webbudget.server.infrastructure.config.bootstrap

import br.com.webbudget.server.domain.exceptions.ErrorCodes.IMPORT_PROCESSING_FAILED
import br.com.webbudget.server.infrastructure.repository.financial.ImportRepository
import io.github.oshai.kotlinlogging.KotlinLogging
import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.stereotype.Component

private val logger = KotlinLogging.logger {}

@Component
class InterruptedImportBootstrap(
    private val importRepository: ImportRepository
) : SmartInitializingSingleton {

    override fun afterSingletonsInstantiated() {

        val failed = importRepository.failProcessing(IMPORT_PROCESSING_FAILED)

        if (failed > 0) {
            logger.warn { "Marked $failed imports interrupted by a restart as failed" }
        }
    }
}
