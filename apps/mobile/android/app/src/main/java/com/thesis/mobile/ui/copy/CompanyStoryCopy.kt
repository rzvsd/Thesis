package com.thesis.mobile.ui.copy

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The words of the weekly company stories. Everyday words, short sentences. */
object CompanyStoryCopy {
    // ---- On Today
    const val BUTTON = "This week’s stories"
    fun fresh(n: Int) = "$n new"
    /** [day] is null when we do not know which Sunday. */
    fun firstOn(day: LocalDate?) = "Your first company stories come on ${day?.let(TodayPageCopy::longDay) ?: "Sunday"}."

    // ---- A story
    fun thisWeek(name: String) = "$name · this week"
    fun weekOf(name: String, week: LocalDate) = "$name · week of ${TodayPageCopy.dayMonth(week)}"
    const val BY_AI = "Written by AI from the company’s reports."
    fun source(title: String, day: LocalDate?) = "Source: $title" + if (day == null) "" else ", ${day.format(Day)}"
    /** One column of the drawing, read aloud. */
    fun spokenBar(label: String, text: String) = "$label: $text"
    /** The place among many pages, in the bar at the top. */
    fun place(i: Int, of: Int) = "$i of $of"

    // ---- The buttons
    const val NEXT = "Next story"

    // ---- The end
    const val END = "That is all for this week."
    fun nextOn(day: LocalDate?) = if (day == null) "New stories come every Sunday." else "New stories come on ${TodayPageCopy.longDay(day)}."

    // ---- States
    const val LOADING = "Loading your stories."
    const val LOAD_FAILED = "The stories could not load. Check your connection and try again."

    /** Held together, so a date never ends up on two lines. */
    private val Day = DateTimeFormatter.ofPattern("d\u00A0MMMM\u00A0yyyy", Locale.ENGLISH)
}
