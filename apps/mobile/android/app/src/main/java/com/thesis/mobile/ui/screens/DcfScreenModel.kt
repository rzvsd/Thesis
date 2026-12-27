package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.Dcf
import com.thesis.mobile.model.DcfCase
import com.thesis.mobile.model.DcfStart
import com.thesis.mobile.ui.components.SliderRange
import com.thesis.mobile.ui.copy.DcfCopy
import com.thesis.mobile.ui.format.Fmt
import java.math.BigDecimal
import java.math.MathContext
import kotlin.math.abs

/** How far each guess can be moved. The return you want always stays above the growth after year ten. */
internal object DcfRanges {
    val growth = SliderRange(-20.0, 40.0, 0.5)
    val discount = SliderRange(5.0, 15.0, 0.5)
    val terminal = SliderRange(0.0, 4.0, 0.25)
    val shares = SliderRange(-30.0, 30.0, 1.0)
}

/** The unit big amounts are typed in: nobody types nine zeros. */
internal enum class AmountUnit(val scale: Double, val word: String) {
    Millions(1e6, DcfCopy.MILLIONS),
    Billions(1e9, DcfCopy.BILLIONS);

    companion object {
        /** Billions once any of [amounts] reaches one, and when none is known. */
        fun of(vararg amounts: Double?): AmountUnit {
            val known = amounts.filterNotNull()
            return if (known.isEmpty() || known.any { abs(it) >= Billions.scale }) Billions else Millions
        }
    }
}

/**
 * The number a person typed, with a point or a comma for the decimals: "12.5", "12,5" and "1,234.50" all read as
 * meant. A lone comma before exactly three digits groups thousands ("1,234"), as the app itself writes them.
 * Null when it is not a number.
 */
internal fun parseAmount(raw: String): Double? {
    val text = plainDigits(raw).trim().replace(Fmt.MINUS, "-").filterNot { it.isWhitespace() || it == '\u00A0' }
    val comma = text.lastIndexOf(',')
    val point = text.lastIndexOf('.')
    val decimals = when {
        comma >= 0 && point >= 0 -> maxOf(comma, point)
        point >= 0 -> point.takeIf { text.count { c -> c == '.' } == 1 } ?: -1
        comma >= 0 -> comma.takeIf { text.count { c -> c == ',' } == 1 && !groupsThousands(text, comma) } ?: -1
        else -> -1
    }
    val plain = text.mapIndexedNotNull { i, c -> if (i == decimals) '.' else c.takeUnless { it == ',' || it == '.' } }.joinToString("")
    if (!Regex("^-?(\\d+\\.?\\d*|\\.\\d+)$").matches(plain)) return null
    return plain.toDoubleOrNull()?.takeIf { it.isFinite() }
}

/** [raw] with the digits and number marks of other scripts as ours: "١٢٫٥" is "12.5". */
internal fun plainDigits(raw: String): String = buildString {
    raw.forEach { c ->
        when {
            c.isDigit() -> append(c.digitToInt())
            c == '\u066B' -> append('.')
            c == '\u066C' -> append(',')
            else -> append(c)
        }
    }
}

/** One comma or point with exactly three digits after it. Not after a zero: "0.500" can only be a half. */
private val OneMarkThreeDigits = Regex("^[-${Fmt.MINUS}]?\\s*[1-9]\\d{0,2}[.,]\\d{3}$")

/** Whether "1.500" stands there, or the like: 1500 to one person and 1.5 to another. */
internal fun hasTwoMeanings(typed: String): Boolean = OneMarkThreeDigits.matches(plainDigits(typed).trim())

/** The two ways to write such a number clearly, "1500" and "1.5"; null when [typed] has one meaning. */
internal fun twoMeanings(typed: String): Pair<String, String>? {
    if (!hasTwoMeanings(typed)) return null
    val text = plainDigits(typed).trim()
    val decimal = text.replace(',', '.').trimEnd('0').trimEnd('.')
    // "1.234" as a decimal keeps its three digits, so a zero after them says what it is.
    return text.filterNot { it == ',' || it == '.' } to if (hasTwoMeanings(decimal)) decimal + "0" else decimal
}

private fun groupsThousands(text: String, comma: Int): Boolean {
    val whole = text.take(comma).removePrefix("-")
    return text.length - comma - 1 == 3 && whole.length in 1..3 && whole != "0"
}

/** [value] as a person would type it in [scale]: "102.4", four digits at most after rounding, no zeros at the end. */
internal fun plainAmount(value: Double?, scale: Double, digits: Int = 4): String {
    if (value == null || !value.isFinite()) return ""
    val rounded = BigDecimal.valueOf(value / scale).let { v ->
        // Rounded to [digits] figures, but never into the whole part: 14776 stays 14776.
        val whole = (v.precision() - v.scale()).coerceAtLeast(0)
        v.round(MathContext(maxOf(digits, whole)))
    }
    return rounded.stripTrailingZeros().toPlainString().let { if (it == "-0") "0" else it }
}

/** A share price or value to the cent, also above 1,000: "$5,214.30", never "$5.21K". */
internal fun priceText(value: Double, currency: String): String {
    val text = Fmt.number(abs(value), 2)
    return (if (value <= -0.005) Fmt.MINUS else "") + Fmt.currencyPrefix(currency) + text
}

/** "+10%", "−10%"; "Same" for no change. */
internal fun shareChangeText(change: Double): String = when {
    change == 0.0 -> DcfCopy.SAME
    change > 0 -> "+${Fmt.pct(change, dp = 0)}"
    else -> Fmt.pct(change, dp = 0)
}

/** The growth of the Careful, Middle and Hopeful case, around the company's own past growth. */
internal fun caseGrowths(start: DcfStart?): List<Double> {
    val own = start?.growth ?: 0.0
    return listOf(own - Dcf.SPREAD, own, own + Dcf.SPREAD)
}

/** The case the current growth stands for, or -1 for a growth of the person's own. */
internal fun caseIndex(case: DcfCase): Int = caseGrowths(case.start).indexOfFirst { abs(it - case.growth) < 1e-9 }
