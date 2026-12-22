package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/** Words of the Name screen's company sections: the figures and filings every company has without a Deep Dive. */
object CompanyCopy {
    const val NUMBERS_KICKER = "Key numbers"
    fun headline(period: String, revenue: String?, growth: String?, grew: Boolean?): String = when {
        revenue == null -> "The company’s own figures, $period"
        growth == null || grew == null -> "Revenue was $revenue in $period"
        grew -> "Revenue grew $growth to $revenue in $period"
        else -> "Revenue fell $growth to $revenue in $period"
    }
    const val NUMBERS_DECK = "From the company’s reports to the SEC, the US market regulator. Tap a figure for its source."
    const val EPS = "Earnings per share, diluted"
    const val CASH = "Cash"
    const val NET_INCOME_DEFINITION = "What was left for shareholders after every cost, interest and tax."
    const val CASH_DEFINITION = "Cash and equivalents at the end of the fiscal year."
    const val FCF_DEFINITION = "Cash from operations less capital spending."
    const val SOURCE = "Annual report to the SEC"
    fun fiscalYear(year: Int): String = "FY$year"
    fun yearTo(date: String): String = "year to $date"

    /** "Quarter to 30 Sep: revenue $94.9B, up 6.1% on a year before; net income $14.7B." */
    fun quarter(end: String, revenue: String?, change: String?, up: Boolean?, netIncome: String?): String? {
        val parts = listOfNotNull(
            revenue?.let { r -> if (change == null || up == null) "revenue $r" else "revenue $r, ${if (up) "up" else "down"} $change on a year before" },
            netIncome?.let { "net income $it" },
        )
        return if (parts.isEmpty()) null else "Quarter to $end: ${parts.joinToString("; ")}."
    }

    fun showYears(n: Int): String = "Show the last $n years"

    const val NO_NUMBERS = "The SEC has no yearly figures for this company in a form Thesis can read. Its filings are below."
    const val NOTHING_YET = "The SEC has no figures or filings for this company in a form Thesis can read."
    const val SEC_DOWN = "The SEC site did not answer just now. This may be an older copy."
    const val SEC_DOWN_EMPTY = "The SEC site did not answer, so there are no figures to show yet."
    const val NOT_LOADED = "Key numbers did not load"
    const val NOT_LOADED_HOW = "Check your connection, then try again."
    const val NONE = "No yearly figures"
    const val QUARTER_ONLY = "No yearly figures yet, only the latest quarter"
    const val TRY_AGAIN = "Try again"

    const val FILINGS_KICKER = "Latest filings"
    fun filingsHeadline(form: String, date: String?): String = if (date == null) "Latest is a $form" else "Latest is a $form, $date"
    const val FILINGS_DECK = "Each one opens on the SEC’s own site."
    fun showAll(n: Int): String = "Show all ${Fmt.number(n.toLong())}"
    const val SHOW_FEWER = "Show fewer"

    // The user's own note on the company, with or without a Deep Dive.
    const val NOTE = "Company note"
    const val NOTE_UNDATED = "Not written yet"
    const val NOTE_UNREAD_TITLE = "Could not read your note"
    const val NOTE_UNREAD = "Your note did not load. Thesis keeps the page closed so nothing you wrote before is replaced."
    const val NOTE_CAPTION = "Saved as you type. It stays here when you build a Deep Dive."
    fun lastWritten(date: String?): String = if (date == null) "Your note on the company" else "Last written on $date"
}
