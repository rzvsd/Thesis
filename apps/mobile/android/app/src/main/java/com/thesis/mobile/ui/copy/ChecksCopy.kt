package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.CheckBasis
import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckStatus
import com.thesis.mobile.ui.format.Fmt
import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode
import kotlin.math.abs

/** Words of "Your checks" on the company page: the lines a person sets, which Thesis tests at every new result. */
object ChecksCopy {
    const val TITLE = "Your checks"
    const val EMPTY = "Set a number your reason depends on, for example operating margin above 40%. Thesis checks it " +
        "against the company’s next results and tells you."
    const val ADD = "Add a check"
    fun full(max: Int): String = "You can have $max checks on a company. Change or remove one to set another."

    /** "2 of your 3 checks hold", as the alert counts them. [newlyBroken]: a single check that held before these results. */
    fun headline(holds: Int, broken: Int, total: Int, newlyBroken: Boolean = true): String = when {
        holds + broken == 0 -> if (total == 1) "Your check has no number yet" else "Your checks have no numbers yet"
        total == 1 -> if (holds == 1) "Your check holds" else "Your check ${brokenWord(newlyBroken).lowercase()}"
        holds == total -> if (total == 2) "Both of your checks hold" else "All $total of your checks hold"
        holds == 0 && broken < total -> "$broken of your $total checks ${if (broken == 1) "does" else "do"} not hold, " +
            (total - broken).let { if (it == 1) "1 has" else "$it have" } + " no number yet"
        holds == 0 -> "None of your $total checks holds"
        holds == 1 -> "1 of your $total checks holds"
        else -> "$holds of your $total checks hold"
    }

    /** [newlyBroken]: it held one period earlier. */
    fun status(status: CheckStatus, newlyBroken: Boolean): String = when (status) {
        CheckStatus.Holds -> "Holds"
        CheckStatus.Broken -> brokenWord(newlyBroken)
        CheckStatus.NotReported -> Words.NOT_REPORTED
    }

    private fun brokenWord(newly: Boolean): String = if (newly) "No longer holds" else "Does not hold"

    fun metric(metric: CheckMetric): String = when (metric) {
        CheckMetric.SalesGrowth -> "Sales growth"
        CheckMetric.ProfitGrowth -> "Profit growth"
        CheckMetric.GrossMargin -> "Gross margin"
        CheckMetric.OperatingMargin -> "Operating margin"
        CheckMetric.NetMargin -> "Profit margin"
        CheckMetric.FreeCashFlow -> "Free cash flow"
    }

    /** [basis]: the time its newest number covers; null when there is none. */
    fun explain(metric: CheckMetric, basis: CheckBasis?): String = when (metric) {
        CheckMetric.SalesGrowth -> "How much more it sold ${comparedWith(basis)}."
        CheckMetric.ProfitGrowth -> "How much more profit it made ${comparedWith(basis)}."
        CheckMetric.GrossMargin -> "The part of sales left after the cost of making what it sells."
        CheckMetric.OperatingMargin -> "The part of sales left after the costs of running the business."
        CheckMetric.NetMargin -> "The part of sales left as profit, after every cost and tax."
        CheckMetric.FreeCashFlow -> "The cash it brought in over a year, less what it spent on buildings and equipment."
    }

    private fun comparedWith(basis: CheckBasis?): String = when (basis) {
        CheckBasis.Quarter -> "in the quarter than a year earlier"
        CheckBasis.TwelveMonths -> "in the 12 months than a year earlier"
        CheckBasis.Year -> "in the year than the year before"
        null -> "than a year earlier"
    }

    /** Why there is no number, so a metric cannot be chosen or a check cannot be judged. */
    fun missing(metric: CheckMetric): String = when (metric) {
        CheckMetric.ProfitGrowth -> "The newest results do not give it, or there was no profit a year earlier to compare with."
        else -> "The company’s newest results do not give this number."
    }
    const val TAKEN = "You already check this one both ways."

    /** "Operating margin above 40%". */
    fun line(metric: CheckMetric, direction: CheckDirection, limit: Double, currency: String): String =
        "${metric(metric)} ${direction(direction).lowercase()} ${limit(metric, limit, currency)}"

    fun direction(direction: CheckDirection): String = if (direction == CheckDirection.Above) "Above" else "Below"

    /**
     * The newest number: "49.8%", "$67.0 billion". Money that would read the same as the line [limit] without being it
     * shows every digit: "$66.987 billion" for a line of $67 billion, and for a line of $66.987 billion.
     */
    fun value(metric: CheckMetric, value: Double, currency: String, limit: Double? = null): String {
        if (!metric.isMoney) return Fmt.pct(value, 1)
        val short = Fmt.money(value * MILLION, currency)
        val looksLikeTheLine = limit != null && short == Fmt.money(limit * MILLION, currency)
        val isARoundLine = limit == value && BigDecimal.valueOf(value).round(MathContext(3)).toDouble() == value
        return if (looksLikeTheLine && !isARoundLine) limit(metric, value, currency) else TodayCardCopy.spokenMoney(short)
    }

    /** A limit exactly as it was typed, without empty decimals: "40%", "12.5%", "$60.25 billion". */
    fun limit(metric: CheckMetric, limit: Double, currency: String): String {
        val minus = if (limit < 0) Fmt.MINUS else ""
        val size = abs(limit)
        if (!metric.isMoney) return "$minus${plain(size)}%"
        val prefix = minus + Fmt.currencyPrefix(currency)
        return when {
            size >= MILLION -> "$prefix${plain(size / MILLION, 6)} trillion"
            size >= THOUSAND -> "$prefix${plain(size / THOUSAND)} billion"
            else -> "$prefix${plain(size)} million"
        }
    }

    private fun plain(v: Double, decimals: Int = 3): String =
        BigDecimal.valueOf(v).setScale(decimals, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

    /** "49.8% in the quarter to 30 Sep 2026". */
    fun reading(value: String, basis: CheckBasis?, end: String?): String = when {
        end == null -> value
        basis == CheckBasis.Quarter -> "$value in the quarter to $end"
        basis == CheckBasis.TwelveMonths -> "$value in the 12 months to $end"
        basis == CheckBasis.Year -> "$value in the year to $end"
        else -> "$value, $end"
    }

    /** "46.3% the quarter before", after the newest number. */
    fun before(value: String, basis: CheckBasis?): String = when (basis) {
        CheckBasis.Quarter -> "$value the quarter before"
        CheckBasis.TwelveMonths -> "$value a quarter earlier"
        CheckBasis.Year -> "$value the year before"
        null -> "$value before"
    }

    // ---- Adding and changing
    const val PICK = "What should Thesis check?"
    fun now(reading: String): String = "Now $reading."
    const val LIMIT = "Your line"
    /** What the alert will do; exactly on the line still holds. */
    fun tells(direction: CheckDirection, limit: String): String =
        if (direction == CheckDirection.Above) "Thesis tells you when it falls below $limit." else "Thesis tells you when it rises above $limit."
    const val BROKEN_NOW = "Today’s number is already on the wrong side of this line. Thesis looks again after each new report."
    const val MINUS_ON = "Make it a minus number"
    const val MINUS_OFF = "Make it a plus number"
    const val NOT_A_NUMBER = "Write a number, such as 40 or 12.5."
    /** For "1.500": what was typed can mean both. */
    fun unclear(whole: String, decimal: String): String = "Write $whole or $decimal."
    fun outOfRange(max: String): String = "Write a number of at most $max."
    fun duplicate(metric: CheckMetric, direction: CheckDirection): String =
        "You already have a check on ${metric(metric).lowercase()} ${direction(direction).lowercase()} a line. Change that one instead."
    fun unit(currency: String, billions: Boolean): String = "${if (billions) "billion" else "million"} ${currency.uppercase()}"
    const val SAVE = "Save check"
    const val SAVED = "Check saved"
    const val REMOVE = "Remove this check"
    const val REMOVED = "Check removed"
    /** Said when the page is gone by the time a save fails. */
    fun notSaved(ticker: String, change: CheckChange): String =
        "Your check on $ticker was not ${if (change is CheckChange.Remove) "removed" else "saved"}."
    const val OTHER_METRIC = "Choose another number"
    const val CHANGE = "Change this check"

    // ---- Alerts off, loading, offline
    const val ALERTS_OFF = "The alert for this is switched off, so Thesis will not tell you. Switch on " +
        "“${AccountCopy.FAMILY_NEW_REPORT}” in ${Words.SETTINGS}."
    const val NOT_LOADED = "Your checks did not load. Check your connection, then try again."
    const val BEHIND = "A newer report is out, but the SEC has not published its numbers as data yet. The numbers here are " +
        "from the report before. Thesis looks again every day."
    const val OLDER = "These could not be refreshed just now, so a newer result may be missing."

    private const val MILLION = 1e6
    private const val THOUSAND = 1e3
}
