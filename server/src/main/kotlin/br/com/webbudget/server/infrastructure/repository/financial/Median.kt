package br.com.webbudget.server.infrastructure.repository.financial

import java.math.BigDecimal
import java.math.RoundingMode

private const val MEDIAN_SCALE = 2
private val TWO = BigDecimal.valueOf(2)

internal fun List<BigDecimal>.median(): BigDecimal? {

    if (isEmpty()) {
        return null
    }

    val sorted = sorted()
    val middle = sorted.size / 2

    return if (sorted.size % 2 == 1) {
        sorted[middle]
    } else {
        sorted[middle - 1].add(sorted[middle]).divide(TWO, MEDIAN_SCALE, RoundingMode.HALF_UP)
    }
}
