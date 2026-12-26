package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.ui.format.Fmt
import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow

/** What the limit is typed in. The server keeps money in millions. */
internal enum class CheckUnit(val scale: Double) { Percent(1.0), Millions(1.0), Billions(1_000.0) }

/** The line of a check: what to suggest, what a person typed, and what the server takes. No Compose, for tests. */
internal object CheckLimits {

    /** Money is typed in billions once today's number or the line itself reaches one. */
    fun unit(metric: CheckMetric, vararg known: Double?): CheckUnit = when {
        !metric.isMoney -> CheckUnit.Percent
        known.any { it != null && abs(it) >= CheckUnit.Billions.scale } -> CheckUnit.Billions
        else -> CheckUnit.Millions
    }

    /**
     * A round number a little on the safe side of [value], so a new check holds today and a small wobble does not
     * trip it: 45 for "above" with a margin of 49.8, 55 for "below".
     */
    fun suggest(value: Double, direction: CheckDirection, metric: CheckMetric): Double {
        val size = 10.0.pow(floor(log10(abs(value).coerceAtLeast(1.0))))
        // A tenth of a number like 1.5 or 15, half of the first digit's worth above that.
        val step = (if (abs(value) < 2 * size) size / 10 else size / 2).coerceAtLeast(if (metric.isMoney) 1.0 else 0.5)
        val line = when (direction) {
            CheckDirection.Above -> floor((value - step / 2) / step) * step
            CheckDirection.Below -> ceil((value + step / 2) / step) * step
        }
        return rounded(line.coerceIn(-max(metric), max(metric)), metric)
    }

    /** [limit] as the text of the field. */
    fun show(limit: Double?, unit: CheckUnit): String =
        if (limit == null) "" else BigDecimal.valueOf(limit / unit.scale).stripTrailingZeros().toPlainString()

    /** What was typed, in the server's unit; null when it is not a number. Commas and points: see [parseAmount]. */
    fun read(typed: String, metric: CheckMetric, unit: CheckUnit): Double? =
        parseAmount(typed.removeSuffix("%"))?.let { rounded(it * unit.scale, metric) }

    fun isMinus(typed: String): Boolean = typed.trim().let { it.startsWith("-") || it.startsWith(Fmt.MINUS) }

    fun flip(typed: String): String = if (isMinus(typed)) typed.trim().drop(1).trim() else "-" + typed.trim()

    fun max(metric: CheckMetric): Double = if (metric.isMoney) 10_000_000.0 else 1_000.0

    fun inRange(limit: Double, metric: CheckMetric): Boolean = abs(limit) <= max(metric)

    /** The server's rule: exactly on the line still holds. */
    fun holds(value: Double, direction: CheckDirection, limit: Double): Boolean =
        if (direction == CheckDirection.Above) value >= limit else value <= limit

    /** Percent to two decimals, money to a whole million: more digits than the numbers themselves have mean nothing. */
    private fun rounded(value: Double, metric: CheckMetric): Double =
        BigDecimal.valueOf(value).setScale(if (metric.isMoney) 0 else 2, RoundingMode.HALF_UP).toDouble()
}
