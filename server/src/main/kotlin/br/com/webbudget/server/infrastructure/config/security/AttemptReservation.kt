package br.com.webbudget.server.infrastructure.config.security

class AttemptReservation(
    private val tracker: AttemptLockoutTracker,
    private val key: String
) : AutoCloseable {

    private var settled = false

    fun fail() {
        settled = true
        tracker.recordFailure(key)
    }

    fun succeed() {
        settled = true
        tracker.recordSuccess(key)
    }

    override fun close() {
        if (!settled) {
            tracker.release(key)
        }
    }
}
