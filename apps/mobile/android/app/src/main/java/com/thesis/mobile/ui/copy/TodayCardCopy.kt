package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.today.GuessResult
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/** The words of the company cards on Today. Everyday words, short sentences. */
object TodayCardCopy {
    const val HOW = "The number is days until results. The empty line waits for the sales of those months."
    fun sales(months: String) = "Sales, $months"
    fun yearEarlier(money: String) = "A year earlier $money"
    fun outOn(day: String) = "Results out on $day"
    const val RESULTS_OUT = "Results are out"
    const val NOT_CHECKED = "Could not check just now"
    const val NEXT = "next"
    const val OUT = "Out"
    const val OUT_TODAY = "today"
    /** In the seal of a company without a next date. */
    const val NO_DATE = "No"
    const val NO_DATE_YET = "date yet"
    fun days(n: Long) = if (n == 1L) "day" else "days"

    // ---- Opened
    fun itDid(whenText: String, did: String) = "${whenText.replaceFirstChar { it.uppercase() }} it $did."
    fun grew(growth: Double): String {
        val n = whole(growth)
        return when {
            n == 0 -> "Its sales stayed about the same."
            n > 0 -> "Its sales grew $n% in a year."
            else -> "Its sales fell ${-n}% in a year."
        }
    }
    fun sold(money: String, months: String) = "It sold $money from $months."
    /** The newest results are out, but not their sales: these are the ones before. */
    fun before(months: String, growth: Double) = "Before that, from $months: ${grew(growth).replaceFirstChar { it.lowercase() }}"
    /** Over the two bars when the sentence above them is about something else. */
    const val BARS = "Its sales"
    const val STILL_READING = "Its sales show up here once we have read its reports."
    const val COULD_NOT_READ = "We could not read its reports just now. We will try again."
    fun dueToday(confirmed: Boolean) =
        if (confirmed) "Its results come today. The company has confirmed it."
        else "Its results should come today. The company has not confirmed it yet."

    // ---- The guess
    fun question(baseline: Double): String {
        val n = whole(baseline)
        val last = when {
            n == 0 -> "about the same as"
            n > 0 -> "$n% higher than"
            else -> "${-n}% lower than"
        }
        return "Last time, sales were $last a year earlier. What do you expect next?"
    }

    /** The two answers. Around zero and below it "more than" would be hard to read. */
    fun more(baseline: Double) = option(baseline, "More than", "Higher sales", "A smaller drop, or growth")
    fun less(baseline: Double) = option(baseline, "Less than", "Lower sales", "A bigger drop")
    private fun option(baseline: Double, above: String, zero: String, below: String): String {
        val n = whole(baseline)
        return if (n > 0) "$above ${pct(baseline)}" else if (n == 0) zero else below
    }

    fun saved(day: String?, confirmed: Boolean): String {
        val at = if (day == null) "" else ", ${on(confirmed)} $day or later"
        return "Saved. We check it when its report arrives$at. You can change it until then."
    }
    fun whenResults(day: String, confirmed: Boolean) = "Results come ${on(confirmed)} $day. We check your guess for you."
    const val WHEN_UNKNOWN = "We check your guess when its report arrives."
    private fun on(confirmed: Boolean) = if (confirmed) "on" else "around"

    // ---- What a card waits for, and how a guess turned out
    fun resultsCameOut(day: String?) = if (day == null) "Its results are out." else "Its results came out on $day."
    const val WAITING_FOR_REPORT = "We fill in the sales when its full report arrives. For a bank that can take some weeks."
    fun waitingWithGuess(more: Boolean, baseline: Double) =
        "${youExpected(more, baseline)} We check it when its full report arrives. For a bank that can take some weeks."
    const val NO_GUESS_POSSIBLE = "No guess this time."
    const val NO_GUESS_POSSIBLE_HOW =
        "These three months do not have the same number of weeks as a year earlier, so the two cannot be compared."
    const val NO_GUESS = "You made no guess this time."
    fun noGuess(before: Double?, growth: Double) =
        if (before == null) "Sales were ${than(growth)} a year earlier. You can make one for its next results."
        else "The time before, it was ${pct(before)}. It is ${pct(growth)} now. You can make one for its next results."

    /** [months] is only said when the guess was on an earlier quarter than the card is about. */
    fun expected(more: Boolean, baseline: Double, growth: Double?, months: String? = null): String {
        val guess = youExpected(more, baseline).let { if (months == null) it else "From $months ${it.replaceFirstChar { c -> c.lowercase() }}" }
        return when {
            growth == null -> guess
            whole(baseline) == 0 -> "$guess They were ${than(growth)} a year earlier."
            else -> "$guess It was ${pct(growth)}."
        }
    }
    private fun youExpected(more: Boolean, baseline: Double) =
        "You expected ${(if (more) more(baseline) else less(baseline)).replaceFirstChar { it.lowercase() }}."

    /** "3% higher than", "about the same as". */
    private fun than(growth: Double): String {
        val n = whole(growth)
        return if (n == 0) "about the same as" else if (n > 0) "$n% higher than" else "${-n}% lower than"
    }

    fun verdict(result: GuessResult): String = when (result) {
        GuessResult.Right -> "You were right."
        GuessResult.Wrong -> "It went the other way."
        GuessResult.Same -> "That is about the same as before, so nobody was wrong."
        GuessResult.NotComparable ->
            "The two years do not have the same number of weeks in these months, so we do not compare them."
    } + " Your guesses stay on this phone."

    /** The quarter of the guess is over, and its growth is not among the numbers we have. */
    const val CANNOT_CHECK = "We can no longer check this guess here. The company’s own reports have the number."

    fun note(day: String?) = if (day == null) "Your note" else "Your note, last changed on $day"
    fun quoted(note: String) = "“$note”"
    const val READ_ANNOUNCEMENT = "Read the announcement"
    const val SEAL_HOW = "The seal: each ring is three months. Bigger waves, faster growth."

    // ---- For a screen reader: whole words where the card has short ones
    const val EXPANDED = "Expanded"
    const val COLLAPSED = "Collapsed"
    fun spokenDays(days: Long, day: LocalDate, confirmed: Boolean): String {
        val date = TodayPageCopy.dayMonth(day)
        return when {
            days == 0L -> if (confirmed) "Results today" else "Results expected today"
            days == 1L -> if (confirmed) "Results tomorrow, $date" else "Results expected tomorrow, $date"
            else -> if (confirmed) "Results in $days days, on $date" else "Results in about $days days, around $date"
        }
    }
    fun spokenNext(day: LocalDate) = "Next results in ${monthLong(day)}"
    fun spokenEmpty(start: LocalDate, end: LocalDate) = "Sales from ${monthLong(start)} to ${monthLong(end)} are still to come"
    fun spokenSales(start: LocalDate, end: LocalDate, money: String) =
        "Sales from ${monthLong(start)} to ${monthLong(end)}: ${spokenMoney(money)}"
    fun spokenYearEarlier(money: String) = yearEarlier(spokenMoney(money))
    const val SPOKEN_AWAITING = "The sales come with its full report"

    /** "$98.4 billion" for "$98.4B": a single letter would be spelled out. */
    fun spokenMoney(shown: String): String = when (shown.last()) {
        'T' -> shown.dropLast(1) + " trillion"
        'B' -> shown.dropLast(1) + " billion"
        'M' -> shown.dropLast(1) + " million"
        'K' -> shown.dropLast(1) + " thousand"
        else -> shown
    }

    private fun monthLong(day: LocalDate): String = day.month.getDisplayName(TextStyle.FULL, Locale.ENGLISH)

    private fun whole(v: Double): Int = BigDecimal.valueOf(v).setScale(0, RoundingMode.HALF_UP).toInt()

    /** "19%", "−3%". */
    fun pct(v: Double): String = whole(v).let { if (it < 0) "−${-it}%" else "$it%" }
}
