package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.today.GuessResult
import java.math.BigDecimal
import java.math.RoundingMode

/** The words of the company cards on Today. Everyday words, short sentences. */
object TodayCardCopy {
    const val HOW = "The number is days until results. The empty line waits for the sales of those months."
    fun sales(months: String) = "Sales, $months"
    fun yearEarlier(money: String) = "A year earlier $money"
    fun outOn(day: String) = "Results out on $day"
    const val NEXT = "next"
    fun days(n: Long) = if (n == 1L) "day" else "days"

    // ---- Opened
    fun itDid(whenText: String, did: String) = "${whenText.replaceFirstChar { it.uppercase() }} it $did."
    fun grew(growth: Double): String = when (val n = whole(growth)) {
        0 -> "Its sales stayed the same in a year."
        else -> if (n > 0) "Its sales grew $n% in a year." else "Its sales fell ${-n}% in a year."
    }
    fun sold(money: String, months: String) = "It sold $money from $months."

    // ---- The guess
    fun question(baseline: Double): String = when (val n = whole(baseline)) {
        0 -> "Last time, sales were the same as a year earlier. What do you expect next?"
        else -> "Last time, sales were ${if (n > 0) "$n% higher" else "${-n}% lower"} than a year earlier. What do you expect next?"
    }
    fun more(baseline: Double) = if (whole(baseline) > 0) "More than ${pct(baseline)}" else "Better than ${pct(baseline)}"
    fun less(baseline: Double) = if (whole(baseline) > 0) "Less than ${pct(baseline)}" else "Worse than ${pct(baseline)}"
    fun saved(day: String?, confirmed: Boolean) =
        if (day == null) "Saved. We check it when its report arrives. You can change it until then."
        else "Saved. We check it when its report arrives, ${if (confirmed) "on" else "around"} $day or later. You can change it until then."
    fun whenResults(day: String, confirmed: Boolean) = "Results come ${if (confirmed) "on" else "around"} $day. We check your guess for you."
    const val WHEN_UNKNOWN = "We check your guess when its report arrives."

    // ---- How it turned out
    fun resultsCameOut(day: String?) = if (day == null) "Its results are out." else "Its results came out on $day."
    const val WAITING_FOR_REPORT = "We fill in the sales when its full report arrives. For a bank that can take some weeks."
    const val NO_GUESS = "You made no guess this time."
    const val NO_GUESS_HOW = "You can make one for its next results."
    fun expected(more: Boolean, baseline: Double, growth: Double?): String {
        val guess = "You expected ${(if (more) more(baseline) else less(baseline)).replaceFirstChar { it.lowercase() }}."
        return if (growth == null) guess else "$guess It was ${pct(growth)}."
    }
    fun verdict(result: GuessResult): String = when (result) {
        GuessResult.Right -> "You were right."
        GuessResult.Wrong -> "It went the other way."
        GuessResult.Same -> "About the same as before, so nobody was wrong."
        GuessResult.NotComparable -> "This time the two quarters do not have the same number of weeks, so we do not compare them."
    } + " Your guesses stay on this phone."

    fun note(day: String?) = if (day == null) "Your note" else "Your note, last changed on $day"
    const val READ_ANNOUNCEMENT = "Read the announcement"
    const val SEAL_HOW = "The seal: each ring is three months. Bigger waves, faster growth."

    // ---- For a screen reader
    fun spokenDays(days: Long, day: String) = when (days) {
        0L -> "Results today"
        1L -> "Results tomorrow, $day"
        else -> "Results in $days days, $day"
    }
    const val SPOKEN_AWAITING = "Results are out. The sales come with its full report"

    private fun whole(v: Double): Int = BigDecimal.valueOf(v).setScale(0, RoundingMode.HALF_UP).toInt()

    /** "19%", "−3%". */
    fun pct(v: Double): String = whole(v).let { if (it < 0) "−${-it}%" else "$it%" }
}
