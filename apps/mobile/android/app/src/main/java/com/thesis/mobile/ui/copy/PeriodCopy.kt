package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.PeriodChoice
import com.thesis.mobile.model.ReportPeriod
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/** The words of a Deep Dive on one year or one quarter (docs/rebuild/DECISIONS.md D21). */
object PeriodCopy {
    const val TITLE = "Which Deep Dive?"
    const val DECK = "Pick the year or the quarter it is about. An older one shows the company as it was known then."
    /** The way to this page for a company that has a Deep Dive already, and what it does. */
    const val ANOTHER = "Choose another reporting period"
    const val ANOTHER_HOW = "See the latest results or explore an earlier year or quarter."
    const val YEAR = "Year"
    const val QUARTER = "Quarter"
    const val NEWEST = "Newest"
    const val HAVE_IT = "You have it"
    const val WRITING = "Being written"
    const val OPEN = "Open"
    const val SHOW_WRITING = "Show how far it is"
    const val GET_NEWEST = "Get the newest one"

    /** "2025" or "Q2 2026"; another text as it came. */
    fun name(period: String): String {
        val p = ReportPeriod.parse(period) ?: return period
        return if (p.quarter == null) "${p.year}" else "Q${p.quarter} ${p.year}"
    }

    /** "AAPL 2025", "Apple Q2 2026"; the company alone without a period. */
    fun named(company: String, period: String?): String = if (period == null) company else "$company ${name(period)}"

    fun get(period: String): String = "Get the Deep Dive on ${name(period)}"

    /** "Oct to Dec 2025", under the name of the period. */
    fun caption(choice: PeriodChoice): String? = months(choice.start, choice.end)?.replaceFirstChar { it.uppercase() }

    /** The calendar months of a period: a company's fiscal year can start in any month. */
    fun months(start: String?, end: String?): String? {
        // A quarter often ends some days before or after the month does, so the month is read two weeks inside it.
        val last = day(end)?.minusDays(EDGE_DAYS) ?: return null
        val first = day(start)?.plusDays(EDGE_DAYS) ?: return "until ${month(last)} ${last.year}"
        return if (first.year == last.year) {
            "${month(first)} to ${month(last)} ${last.year}"
        } else {
            "${month(first)} ${first.year} to ${month(last)} ${last.year}"
        }
    }

    /** "Jul to Sep 2026": the calendar quarter [quarter] of [year], on an axis that several companies share. */
    fun calendarQuarter(year: Int, quarter: Int): String {
        val first = LocalDate.of(year, quarter * 3 - 2, 1)
        return "${month(first)} to ${month(first.plusMonths(2))} $year"
    }

    private const val EDGE_DAYS = 14L
    private fun day(raw: String?): LocalDate? = raw?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() }
    private fun month(day: LocalDate): String = day.month.getDisplayName(TextStyle.SHORT, Locale.US)

    const val ONLY_YEARS =
        "There are no quarters to pick here. Many companies from outside the US send the SEC one report a year."
    const val ONLY_QUARTERS = "There is no full year to pick yet."
    const val OLDER_LIST = "The SEC can’t be reached right now, so the newest report may be missing here."

    const val FAILED_TITLE = "The years and quarters didn’t load"
    const val SEC_TITLE = "The SEC can’t be reached right now"
    const val SEC_CAUSE = "The years and quarters come from there. Try again in a moment."
    /** Over a list with years only, whose quarters the SEC did not give just now. */
    const val QUARTERS_UNREAD = "$SEC_TITLE. $SEC_CAUSE"

    const val EMPTY_TITLE = "No Deep Dive on this company yet"
    fun emptyCause(name: String): String =
        "The SEC has no yearly report of $name with numbers that Thesis can read."
    const val UNKNOWN_TITLE = "Thesis doesn’t know this company"
    fun unknownCause(ticker: String): String = "There is no company with the ticker $ticker in the list. Go back and check it."

    /** The generation screen: true for the newest period and for an older one. */
    const val BUILDING_LEDE = "From the company’s own yearly reports (10-K) and quarterly reports (10-Q)."
}
