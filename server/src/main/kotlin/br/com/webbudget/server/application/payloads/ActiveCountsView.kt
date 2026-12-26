package br.com.webbudget.server.application.payloads

data class ActiveCountsView(
    val active: Int,
    val inactive: Int,
    val total: Int
) {

    companion object {

        fun of(counts: Map<Boolean, Int>): ActiveCountsView = ActiveCountsView(
            active = counts[true] ?: 0,
            inactive = counts[false] ?: 0,
            total = counts.values.sum()
        )
    }
}
