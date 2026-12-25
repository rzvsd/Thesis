package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/** Words of the company page's own sections: the figures and reports every company has without a Deep Dive. */
object CompanyCopy {
    const val NUMBERS_KICKER = "Key numbers"
    fun headline(period: String, revenue: String?, growth: String?, grew: Boolean?): String = when {
        revenue == null -> "The company’s own figures, $period"
        growth == null || grew == null -> "Sales were $revenue in $period"
        grew -> "Sales grew $growth to $revenue in $period"
        else -> "Sales fell $growth to $revenue in $period"
    }
    const val NUMBERS_DECK = "From the company’s reports to the SEC, the US market regulator. Tap a figure for its source."
    const val EPS = "Profit per share"
    const val CASH = "Cash"
    const val NET_INCOME_DEFINITION = "What was left for shareholders after every cost, interest and tax."
    const val CASH_DEFINITION = "Cash and equivalents at the end of the company’s year."
    const val FCF_DEFINITION = "The cash the business brought in, less what it spent on buildings and equipment."
    const val SOURCE = "${Words.YEARLY_REPORT}, sent to the SEC"
    fun fiscalYear(year: Int): String = "FY$year"
    fun yearTo(date: String): String = "year to $date"

    /** "Quarter to 30 Sep: sales $94.9B, up 6.1% in a year; profit $14.7B." */
    fun quarter(end: String, revenue: String?, change: String?, up: Boolean?, netIncome: String?): String? {
        val parts = listOfNotNull(
            revenue?.let { r -> if (change == null || up == null) "sales $r" else "sales $r, ${if (up) "up" else "down"} $change in a year" },
            netIncome?.let { "profit $it" },
        )
        return if (parts.isEmpty()) null else "Quarter to $end: ${parts.joinToString("; ")}."
    }

    fun showYears(n: Int): String = "Show the last $n years"

    const val NO_NUMBERS = "The SEC has no yearly figures for this company in a form Thesis can read. Its reports are below."
    const val NOTHING_YET = "The SEC has no figures or reports for this company in a form Thesis can read."
    const val SEC_DOWN = "The SEC site did not answer just now. This may be an older copy."
    const val SEC_DOWN_EMPTY = "The SEC site did not answer, so there are no figures to show yet."
    const val NOT_LOADED = "Key numbers did not load"
    const val NOT_LOADED_HOW = "Check your connection, then try again."
    const val NONE = "No yearly figures"
    const val QUARTER_ONLY = "No yearly figures yet, only the latest quarter"
    const val TRY_AGAIN = "Try again"

    const val FILINGS_KICKER = "Latest from the company"
    /** "Quarterly report (10-Q), 4 Nov". */
    fun filingsHeadline(form: String, date: String?): String = listOfNotNull(formName(form), date).joinToString(", ")
    private fun formName(form: String): String = when (form.trim().uppercase()) {
        "10-K" -> Words.YEARLY_REPORT
        "10-Q" -> Words.QUARTERLY_REPORT
        "8-K" -> "Company news (8-K)"
        else -> form
    }
    /** The server's name of a report. Names stored before 25 December 2026 say "Annual report". */
    fun filingTitle(raw: String): String = raw.replace("Annual report", "Yearly report").replace("annual report", "yearly report")
    const val FILINGS_DECK = "Each one opens on the SEC’s own site."
    fun showAll(n: Int): String = "Show all ${Fmt.number(n.toLong())}"
    const val SHOW_FEWER = "Show fewer"

    // "Why this company?": the user's own note on the company, with or without a Deep Dive.
    const val WHY_WRITE = "Write your reason"
    const val WHY_CHANGE = "Change your reason"
    const val WHY_DONE = "Done"
    /** Under the open editor: when it is saved, and that following is not needed. */
    const val WHY_SAVED = "Saved as you type, also for a company you do not follow."
    fun whyWritten(date: String): String = "Written on $date"
    const val NOTE_UNREAD = "Your reason did not load. You can write here once it has, so nothing you wrote before is lost."

    // "Do more with Apple".
    fun doMoreWith(company: String): String = "Do more with $company"
    const val DO_COMPARE = "Compare"
    const val DO_COMPARE_HOW = "See its numbers next to other US companies."
    const val DO_STRESS_HOW = "See how a shock, such as a recession, could touch it."
    const val DO_WORTH_HOW = "Work out a value per share from your own guesses."
    const val DO_OPEN_DEEP_DIVE_HOW = "Read what Thesis found in its latest report."
    const val DO_GET_DEEP_DIVE_HOW = "Have its latest report explained in plain words."

    private val LegalForm = Regex("""[,\s]+(?:&\s*)?(?:inc|incorporated|corp|corporation|co|company|ltd|limited|plc|llc|lp|n\.?v|s\.?a|s\.?e|ag)\.?$""", RegexOption.IGNORE_CASE)
    private const val SHORT_NAME_MAX = 24

    /** What a person calls the company: "Apple" for "Apple Inc."; the [ticker] without a name or with a long one. */
    fun shortName(company: String?, ticker: String): String {
        var name = company?.trim().orEmpty()
        while (true) {
            val shorter = name.replace(LegalForm, "").trimEnd(' ', ',', '&')
            if (shorter == name || shorter.isEmpty()) break
            name = shorter
        }
        return name.takeIf { it.isNotEmpty() && it.length <= SHORT_NAME_MAX } ?: ticker
    }
}
