package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.TodayEventKind
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The words of the landscape of dates on Today. Everyday words, short sentences. */
object TodayLandCopy {
    const val CAPTION = "Each hill is a date. The taller the hill, the more it matters."
    /** For a screen reader: the landscape as one thing that can be moved. */
    const val LAND = "Your dates, day by day"
    const val NEXT = "Next date"
    const val PREVIOUS = "Previous date"

    fun kind(kind: TodayEventKind): String = when (kind) {
        TodayEventKind.Company -> TodayPageCopy.COMPANIES
        TodayEventKind.Economy -> TodayPageCopy.LANE_ECONOMY
        TodayEventKind.World -> TodayPageCopy.LANE_WORLD
        TodayEventKind.Market -> "US stock market"
    }
    fun expected(kind: String) = "$kind, expected"

    fun inDays(days: Int) = when (days) {
        0 -> TodayPageCopy.TODAY
        1 -> "Tomorrow"
        else -> "In $days days"
    }
    fun cameOut(time: String) = "Came out today at $time"
    fun until(day: LocalDate) = "until ${TodayPageCopy.dayMonth(day)}"
    fun shortDay(day: LocalDate): String = day.format(ShortDay)
    fun join(vararg parts: String?): String = parts.filterNotNull().joinToString(", ")

    const val NOTHING_TODAY = "Nothing planned today"
    const val NOTHING_AHEAD = "There is nothing in the next weeks either."
    const val NO_DATES_TODAY = "No dates for today"
    /** The dates we have end within the weeks the land shows. */
    fun nothingUntil(day: String) = "There is nothing until $day. ${TodayPageCopy.noDatesAfter("that")}"
    fun nextUp(title: String, days: Int) = "The next date is $title, ${inDays(days).replaceFirstChar { it.lowercase() }}."

    fun also(title: String) = "Also: $title"
    const val MORE = "More"
    /** What a tap on the text does, for a screen reader. */
    const val READ_MORE = "read more"

    /** "Microsoft, Fed"; the rest of a crowded day as a number: "Microsoft, Apple +2". */
    fun names(all: List<String>): String =
        all.take(2).joinToString(", ") + if (all.size > 2) " +${all.size - 2}" else ""

    private val ShortDay = DateTimeFormatter.ofPattern("EEE d MMM", Locale.ENGLISH)
}
