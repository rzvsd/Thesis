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

    /**
     * What was typed, in the server's unit; null when it is not a number, or when its meaning is not clear ([unclear]).
     * Commas and points: see [parseAmount]. No percent here runs into the thousands, so "1,250" is 1.25 there.
     */
    fun read(typed: String, metric: CheckMetric, unit: CheckUnit): Double? {
        val text = typed.trim().removeSuffix("%").trim()
        val lone = ONE_MARK_THREE_DIGITS.matches(text)
        if (lone && metric.isMoney) return null
        return parseAmount(if (lone) text.replace(',', '.') else text)?.let { rounded(it * unit.scale, metric) }
    }

    /** Money such as "1.500" is 1500 to one person and 1.5 to another: both ways to write it clearly, else null. */
    fun unclear(typed: String, metric: CheckMetric): Pair<String, String>? {
        val text = typed.trim()
        if (!metric.isMoney || !ONE_MARK_THREE_DIGITS.matches(text)) return null
        val decimal = text.replace(',', '.').trimEnd('0').trimEnd('.')
        // "1.234" as a decimal keeps its three digits, so a zero after them says what it is.
        return text.filterNot { it == ',' || it == '.' } to if (ONE_MARK_THREE_DIGITS.matches(decimal)) decimal + "0" else decimal
    }

    /** Whether [typed] still is the number the field came with, apart from its minus: then nothing about it is unclear. */
    fun isUntouched(typed: String, shown: String): Boolean = plus(typed) == plus(shown)

    private fun plus(text: String): String = if (isMinus(text)) flip(text) else text.trim()

    fun isMinus(typed: String): Boolean = typed.trim().let { it.startsWith("-") || it.startsWith(Fmt.MINUS) }

    fun flip(typed: String): String = if (isMinus(typed)) typed.trim().drop(1).trim() else "-" + typed.trim()

    fun max(metric: CheckMetric): Double = if (metric.isMoney) 10_000_000_000.0 else 1_000.0

    fun inRange(limit: Double, metric: CheckMetric): Boolean = abs(limit) <= max(metric)

    fun holds(value: Double, direction: CheckDirection, limit: Double): Boolean = direction.holds(value, limit)

    /** One comma or point with exactly three digits after it. Not after a zero: "0.500" can only be a half. */
    private val ONE_MARK_THREE_DIGITS = Regex("^[-${Fmt.MINUS}]?\\s*[1-9]\\d{0,2}[.,]\\d{3}$")

    /** Percent to two decimals, money to a thousand: "12.5" million must not become 13, or a check could turn around. */
    private fun rounded(value: Double, metric: CheckMetric): Double =
        BigDecimal.valueOf(value).setScale(if (metric.isMoney) 3 else 2, RoundingMode.HALF_UP).toDouble()
}
