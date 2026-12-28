package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.ui.format.Fmt
import kotlin.math.abs

/**
 * Copy of the Research area (WP-E, docs/app-redesign/DESIGN-DIRECTION.md 5.12, 5.17 to 5.20, 5.26, 5.27): the
 * Research root, All Deep Dives, What changed, Compare companies, Search, Results day and Stress test. Sentence case,
 * product vocabulary, typographic quotes and apostrophes (U+2018, U+2019, U+201C, U+201D), no em dash. Section
 * headlines are sentences built from data; the static ones are the fallbacks for when there is no data (rubric C1).
 */
object ResearchCopy {
    // ---- Shared

    const val DEEP_DIVE = Words.DEEP_DIVE
    const val PULSE = TodayPageCopy.MARKETS
    const val COPY_TABLE = "Copy as table"
    const val COPIED = "Copied"
    const val SHOW_ALL = "Show all"
    const val SHOW_LESS = "Show less"
    const val MORE_OPTIONS = "More options"

    /** "Deep Dive · 2025", or "Deep Dive" while the period is not known. */
    fun deepDiveLine(period: String?): String = if (period.isNullOrBlank()) DEEP_DIVE else "$DEEP_DIVE · $period"

    /** "8 companies". */
    fun companies(n: Int): String = Fmt.count(n, "company", "companies")

    /** The row that leads to Compare from a page about one or more companies. */
    /** The bar's title: the page says the whole name under it, and a bar has one line. */
    const val COMPARE = "Compare"
    const val COMPARE_THESE = Words.COMPARE_COMPANIES
    const val COMPARE_THESE_CAPTION = "See sales, profit and debt next to other companies"

    // ---- Research root (5.12)

    const val RESEARCH_TITLE = "Research"
    /** The coverage claim is ProductCopy's, as on onboarding and the empty states (one promise everywhere). */
    const val RESEARCH_DECK = "Look closer at ${ProductCopy.coverage}."
    const val DIVES_KICKER = "Deep Dives"
    const val DIVES_HEADLINE = "Get to know one company"
    const val DIVES_DECK = "A Deep Dive is what Thesis writes after reading the company’s own reports."
    const val TICKER_LABEL = "Company"
    const val OPEN_REPORT = Words.OPEN_DEEP_DIVE
    const val BUILD_REPORT = Words.GET_DEEP_DIVE
    const val FIELD_HELPER_EMPTY = "Type a company’s name or its ticker, such as AAPL."

    /** What the field's action will do for [ticker], said before the tap (principle 11). */
    fun fieldHelper(ticker: String, opens: Boolean, openedAgo: String?): String =
        if (opens) {
            "You opened it ${openedAgo?.let(::keepTogether) ?: "before"}."
        } else {
            "Thesis reads the latest yearly report (10-K) and quarterly report (10-Q) of $ticker, then writes a Deep Dive."
        }

    /** Search was pressed on a text that names no company exactly. */
    const val TAP_ONE = "Tap the company you mean in the list above."

    /** The typed ticker is no listed company's (T-06): nothing to build, and a pointer to what will work. */
    fun noSuchTicker(ticker: String, hasSuggestions: Boolean): String =
        if (hasSuggestions) {
            "Pick a company above to use its ticker."
        } else {
            "No NYSE or Nasdaq company has the ticker $ticker. Check the spelling, or type the company’s name."
        }

    /** The full list of Deep Dives, named by the texts below too. */
    const val HISTORY_TITLE = "All Deep Dives"
    const val YOURS_KICKER = "Your Deep Dives"
    /** Under the kicker: how many there are, and that they stay. */
    fun yoursLine(n: Int): String = if (n == 1) "You have 1. It always stays here." else "You have ${Fmt.number(n.toLong())}. They always stay here."
    /** Under a company: "Deep Dive · Q3 2026", or "3 Deep Dives · Q3 2026, 2025, Q2 2026". */
    fun divesLine(n: Int, periods: List<String>): String {
        if (n == 1) return deepDiveLine(periods.firstOrNull())
        val count = Fmt.count(n, DEEP_DIVE, "${DEEP_DIVE}s")
        if (periods.isEmpty()) return count
        val more = periods.size - PERIODS_LISTED
        return "$count · ${periods.take(PERIODS_LISTED).joinToString(", ")}${if (more > 0) " and $more more" else ""}"
    }
    private const val PERIODS_LISTED = 3

    /** A Deep Dive under its company: "Full year 2025", "Q3 2026", or "Deep Dive" while the period is not known. */
    fun diveTitle(period: String?, fullYear: Boolean): String = when {
        period == null -> DEEP_DIVE
        fullYear -> "Full year $period"
        else -> period
    }
    fun lastOpened(ago: String): String = "Opened ${keepTogether(ago)}"
    /** The button for the Deep Dive the field found: "Open the Deep Dive on Q3 2026". */
    fun openDive(period: String?): String = if (period == null) OPEN_REPORT else "$OPEN_REPORT on $period"
    const val RECENT_EMPTY = "The Deep Dives you get will appear here."
    const val RECENT_EMPTY_HOW = "Type a company above to get your first one."

    fun continueReading(ticker: String): String = "Continue reading $ticker"
    /** A past issue of Morning markets left mid-way: "Continue Morning markets of 24 Nov". */
    fun continuePulse(date: String): String = if (date.isBlank()) "Continue $PULSE" else "Continue $PULSE of $date"

    /** "Where you left it, 19 h ago": the time never breaks across lines ("19 / h ago" at 2.0x). */
    fun continueCaption(ago: String): String = "Where you left it, ${keepTogether(ago)}"

    /** [s] with its spaces made non-breaking, so a short figure and its unit stay on one line. */
    fun keepTogether(s: String): String = s.replace(' ', '\u00A0')
    const val DISMISS = "Dismiss"

    const val TOOLS_KICKER = "Tools"
    const val TOOLS_HEADLINE = "Try things out yourself"
    const val TOOL_COMPARE = Words.COMPARE_COMPANIES
    const val TOOL_COMPARE_CAPTION = "See 2 to ${ResearchSettings.COMPARE_MAX} companies side by side, on the numbers you choose"
    const val TOOL_STRESS = Words.STRESS_TEST
    const val TOOL_STRESS_CAPTION = "See how hard a recession or a high oil price could hit a company"

    const val MARKET_KICKER = "The market"
    const val MARKET_HEADLINE = "What is going on around your companies"
    const val TOOL_MACRO = Words.MARKET_PRESSURE
    const val TOOL_MACRO_CAPTION = "Is the economy calm or tense right now?"
    const val TOOL_DIGEST = Words.YOUR_WEEK
    const val TOOL_DIGEST_CAPTION = TodayPageCopy.WEEK_HOW

    // ---- All Deep Dives (5.18; "History" in the code). Morning markets is not in this list (owner decision B1).

    const val HISTORY_CAPTION = "Find one by company, year or quarter"
    const val HISTORY_DECK = "Every Deep Dive you have, company by company, even for companies you removed. The company you opened last comes first."
    /** "9 Deep Dives · latest 2 h ago". An issue of Morning markets is not a Deep Dive, so it is counted on its own. */
    fun historyMeta(reports: Int, briefs: Int, latestAgo: String?): String =
        listOfNotNull(
            Fmt.count(reports, "Deep Dive", "Deep Dives").takeIf { reports > 0 || briefs == 0 },
            Fmt.count(briefs, "$PULSE issue", "$PULSE issues").takeIf { briefs > 0 },
            latestAgo?.let { "latest ${keepTogether(it)}" },
        ).joinToString(" · ")

    const val FILTER_ALL = "All"
    const val FILTER_DEEP_DIVES = "Deep Dives"
    const val FILTER_NOTES = "With notes"
    const val FILTER_FIELD = "Find a company"
    const val FILTER_YEAR = "Year"
    const val FILTER_PERIOD = "Part of the year"
    /** The chip for Deep Dives on a whole year; the quarters are "Q1" to "Q4". */
    const val FULL_YEAR = "Full year"
    fun quarter(n: Int): String = "Q$n"
    const val CLEAR_FILTERS = "Show all"
    const val HISTORY_NO_PERIOD = "You have no Deep Dive for this choice."
    const val HISTORY_EMPTY = "The Deep Dives you open will appear here."
    const val HISTORY_EMPTY_HOW = "Get one in Research, or on the page of a company."
    const val HISTORY_NO_NOTES = "You have not written a note on a Deep Dive yet."
    fun historyNoMatch(query: String): String = "No Deep Dive matches “$query”."
    const val HISTORY_REFRESH_FAILED = "The list couldn’t refresh. What you see may be out of date."
    const val HISTORY_LOAD_SUBJECT = "your Deep Dives"
    /** The day header of a Deep Dive whose date is not readable. */
    const val PULSE_LINE = "The market news of the morning"

    // ---- What changed (5.17; "Compare reports" in the code): one company's Deep Dive next to an earlier one

    const val WHAT_CHANGED_LINE = "One company, then and now."
    const val COMPARE_ACTION = Words.WHAT_CHANGED
    const val COMPARE_CANCEL = "Cancel"
    const val COMPARE_BANNER = "$WHAT_CHANGED_LINE Pick two Deep Dives of the same company: two on full years, " +
        "or two on quarters."
    const val COMPARE_PICK_TWO = "Pick two Deep Dives"
    const val COMPARE_PICK_ONE_MORE = "1 of 2 picked"
    fun compareRun(ticker: String, older: String, newer: String): String = "What changed for $ticker, $older to $newer"

    const val WHY_PULSE = "This is market news, not a Deep Dive"
    const val WHY_OTHER_COMPANY = "Another company. Pick two of the same company."
    const val WHY_NOT_LIKE = "One is on a full year, the other on a quarter"
    /**
     * The pick covers the same period as the first one. Worded on the period, not the company's report: until the list
     * knows which one each Deep Dive read (HANDOFF-E), the period is the latest annual row it holds.
     */
    fun whySamePeriod(annual: Boolean): String =
        if (annual) "Covers the same year as your first pick" else "Covers the same quarter as your first pick"
    const val WHY_UNKNOWN_FILING = "Open this Deep Dive once, so Thesis knows its period"
    const val WHY_TWO_PICKED = "You have picked two already"

    fun compareReportsSubtitle(ticker: String, older: String, newer: String): String = "$ticker · $older to $newer"

    /** The deck under the result title: what is compared, and when each Deep Dive was written. */
    fun compareReportsDeck(company: String, annual: Boolean, olderBuilt: String?, newerBuilt: String?): String {
        val kind = if (annual) "yearly reports" else "quarters"
        val written = if (olderBuilt != null && newerBuilt != null) ", written $olderBuilt and $newerBuilt" else ""
        return "$WHAT_CHANGED_LINE Two Deep Dives on the $kind of $company$written."
    }

    /**
     * The key-figure result in words: "Sales up 6.4%, operating margin up 0.5 points"; null when neither is known.
     * [operatingMarginPoints] is the change in points between the two margins as shown.
     */
    fun compareReportsHeadline(revenueChangePct: Double?, operatingMarginPoints: Double?): String? {
        val sales = revenueChangePct?.let {
            when {
                abs(it) < 0.05 -> "sales flat"
                it > 0 -> "sales up ${Fmt.pct(abs(it), dp = 1)}"
                else -> "sales down ${Fmt.pct(abs(it), dp = 1)}"
            }
        }
        val margin = operatingMarginPoints?.let {
            when {
                abs(it) < 0.05 -> "operating margin flat"
                it > 0 -> "operating margin up ${Fmt.number(abs(it), 1)} points"
                else -> "operating margin down ${Fmt.number(abs(it), 1)} points"
            }
        }
        return listOfNotNull(sales, margin).joinToString(", ").ifBlank { null }?.replaceFirstChar { it.uppercase() }
    }
    /** "2025 vs 2024: sales up 6.4%, operating margin up 0.5 points": the result with its basis first. */
    fun withBasis(newer: String, older: String, result: String): String =
        "$newer vs $older: ${result.replaceFirstChar { it.lowercase() }}"
    fun basis(newer: String, older: String, sameQuarter: Boolean): String =
        if (sameQuarter) "$newer vs $older, same quarter" else "$newer vs $older"
    /** Under the key figures: the older period stands there with the numbers of the newer Deep Dive. */
    fun newerNumbers(company: String, period: String, now: String, then: String): String =
        "$company has since given other numbers for $period, for example without a part it sold: sales of $now instead of $then. " +
            "The table shows the new ones, from the newer Deep Dive, so that both sides are counted the same way."
    fun onlyInNewer(period: String): String =
        "The numbers of $period come from the newer Deep Dive, because the older one does not have its sales."
    const val NO_CASH_CHANGE = "Free cash flow was not counted anew, so its change is left out."
    fun newerShares(period: String): String =
        "The shares of $period come from the newer Deep Dive, so that a stock split does not look like more or fewer shares."
    /** Under the key figures: why there is no change. */
    fun countedDifferently(company: String, older: String, newer: String): String =
        "$company counts its sales differently in $newer than in $older, for example without a part it sold. The two do not " +
            "compare, so there is no change here."
    fun notInNewer(period: String): String =
        "The newer Deep Dive has no sales for $period, so Thesis can’t tell if both are counted the same way. That is why there is no change here."
    const val KEY_FIGURES_KICKER = "Key figures"
    const val KEY_FIGURES_FALLBACK = "The company’s numbers, then and now"
    const val VERDICTS_KICKER = "In one sentence"
    const val VERDICTS_HEADLINE = "What each Deep Dive said"
    const val NO_VERDICT = "This Deep Dive has no one-sentence summary."
    const val NOTES_KICKER = "Your notes"
    fun notesHeadline(count: Int): String =
        if (count == 0) "No notes on these two Deep Dives yet" else "${Fmt.count(count, "note", "notes")} on these two Deep Dives"
    const val OPEN_THIS_REPORT = Words.OPEN_DEEP_DIVE
    const val COMPARE_REPORTS_FAILED = "these two Deep Dives"
    const val NOT_LIKE_FOR_LIKE = "One of these Deep Dives is on a full year, the other on a quarter."
    const val NOT_LIKE_FOR_LIKE_HOW = "Pick two on full years, or two on quarters."
    const val SAME_FILING = "Both Deep Dives read the same report, so nothing changed."
    const val SAME_FILING_HOW = "Pick one on an earlier year or quarter to see what changed."
    const val OTHER_COMPANIES = "These Deep Dives are on different companies."
    const val OTHER_COMPANIES_HOW = "To see two or more companies side by side, use ${Words.COMPARE_COMPANIES}."
    const val CHANGE = "Change"
    const val CHANGE_UNIT = "Change unit"
    const val YOUR_NOTE = "Your note"

    // Units in "Copy as table": the cells are plain numbers, the unit is in the label or its own column.
    const val UNIT_USD_BN = "USD bn"
    const val UNIT_OWN_CURRENCY = "own currency"
    /** "EUR bn"; [currency] is null when the columns report in different ones. */
    fun unitBillions(currency: String?): String = if (currency == null) "$UNIT_OWN_CURRENCY, bn" else "$currency bn"
    const val UNIT_USD = "USD"
    const val UNIT_MILLIONS = "millions"
    const val UNIT_PCT = "%"
    const val UNIT_POINTS = "points"

    /** "Sales (USD bn)". */
    fun withUnit(name: String, unit: String): String = "$name ($unit)"

    // ---- Compare companies (5.26; "Compare names" in the code)

    /** The caption over the ticker links under the table (5.25: every visible ticker opens its page). */
    const val OPEN_A_NAME = "Open a company"
    fun openNameDescription(name: String): String = "Open $name"
    fun compareNamesSubtitle(subject: String, others: List<String>): String =
        if (others.isEmpty()) subject else "$subject with ${others.joinToString(", ")}"
    fun compareNamesTitle(subject: String, others: List<String>): String = when (others.size) {
        0 -> subject
        1 -> "$subject with ${others[0]}"
        else -> "$subject with ${others.dropLast(1).joinToString(", ")} and ${others.last()}"
    }
    const val COMPARE_NAMES_DECK =
        "The numbers of each company’s latest yearly report. A company’s year can end in any month."
    const val COMPARE_YEARS_DECK = "The numbers of each year, from the companies’ own reports. Growth is against the year before."
    const val COMPARE_QUARTERS_DECK =
        "The numbers of each quarter alone, from the companies’ own reports. Growth is against the same quarter a year before."

    /** Under the table: "Not the same months: Oct 2024 to Sep 2025 for Apple; Jul 2024 to Jun 2025 for Microsoft." */
    fun differentMonths(namesByMonths: Map<String, List<String>>): String = "Not the same months: " +
        namesByMonths.entries.joinToString("; ") { (months, names) ->
            "$months for ${if (names.size == 1) names.single() else "${names.dropLast(1).joinToString(", ")} and ${names.last()}"}"
        } + "."
    /** One quarter that is Q4 at one company and Q1 at another. */
    fun sameMonths(months: String): String = "These are the same months, $months. Each company counts its quarters in its own way."
    /**
     * Under the table: why a [company] has no growth in these [periods], and what else is missing for the same reason; and
     * which periods beside each other are counted in an [older] and in a [newer] way.
     */
    fun recounted(
        company: String,
        periods: List<String>,
        numbers: List<String>,
        older: List<String> = emptyList(),
        newer: List<String> = emptyList(),
    ): String = listOfNotNull(
        "$company has since changed how it counts its sales, for example without a part it sold or split off.",
        "So there is ${listed(numbers.map { "no ${inSentence(it)}" })} for ${listed(periods)}: the numbers behind it do not fit together."
            .takeIf { periods.isNotEmpty() },
        "${listed(older)} ${if (older.size == 1) "is" else "are"} counted in an older way than ${listed(newer)}, so their sales do not compare."
            .takeIf { older.isNotEmpty() },
    ).joinToString(" ")
    /** The same in the source sheet of such a number. */
    const val RECOUNTED_WHY =
        "Left out: the company has since changed how it counts its sales, so the two numbers behind this one do not fit together."
    const val COMPARE_NAMES_TOO_FEW_HOW = "Then choose the numbers you want to see."
    const val PICK_COMPANIES = "Choose companies"
    const val COMPARE_NAMES_FAILED = "these companies"
    /** The header of a company whose figures did not load, over the way to load them again. */
    const val COLUMN_LOAD_FAILED = "Couldn’t load"

    /** "Couldn’t load the figures of MSFT." / "Couldn’t load the figures of MSFT and NVDA." */
    fun columnsLoadFailed(tickers: List<String>): String =
        if (tickers.size == 1) {
            "Couldn’t load the figures of ${tickers.single()}."
        } else {
            "Couldn’t load the figures of ${tickers.dropLast(1).joinToString(", ")} and ${tickers.last()}."
        }

    // The sort control over the table.
    fun sortBy(what: String): String = "Sort by: $what"
    const val SORT_TITLE = "Sort by"
    const val SORT_YOUR_ORDER = "Your order"
    const val SORT_HIGH_FIRST = "Highest first"
    const val SORT_LOW_FIRST = "Lowest first"
    /** What a tap on the direction does, for a screen reader. */
    fun sortFlip(highFirst: Boolean): String = if (highFirst) "Show the lowest first" else "Show the highest first"

    /** A column's filing line in "Copy as table": "Yearly report · Deep Dive of 24 Nov". */
    fun formFiled(form: String, day: String): String = "$form, filed $day"
    fun formBuilt(form: String, built: String): String = "$form · $DEEP_DIVE of $built"

    /** A value-checks cell: 4 of 6 checks pass. */
    fun signalsMet(met: Int, available: Int): String = "${Fmt.number(met.toLong())} of ${Fmt.number(available.toLong())}"

    /** The median of the checks that pass, in the cells' unit: "4 of 6", "3.5 of 6". */
    fun signalsMetMedian(met: Double, available: Int): String {
        val dp = if (met == kotlin.math.floor(met)) 0 else 1
        return "${Fmt.number(met, dp)} of ${Fmt.number(available.toLong())}"
    }

    private fun ofThe(n: Int): String? = when (n) {
        2 -> "of the two"
        3 -> "of the three"
        4 -> "of the four"
        5 -> "of the five"
        else -> null
    }

    /** "of the three", or "of the two with this number" when [all] companies are in the table and [n] have the figure. */
    private fun ofThose(n: Int, all: Int): String? = ofThe(n)?.let { if (n < all) "$it with this number" else it }

    /** "MSFT has the highest operating margin of the three". */
    fun widestMarginHeadline(ticker: String, n: Int, all: Int): String? =
        ofThose(n, all)?.let { "$ticker has the highest operating margin $it" }

    /** "AAPL has the most sales of the three". */
    fun largestRevenueHeadline(ticker: String, n: Int, all: Int): String? =
        ofThose(n, all)?.let { "$ticker has the most sales $it" }

    /** Under a table with that word in it: it says what was looked for, not that the company hides something. */
    const val NOT_REPORTED_MEANS =
        "${Words.NOT_REPORTED}: we did not find this number, or the numbers behind it, in the company’s own report."
    /** Under the table: what its last column is. */
    const val MEDIAN_MEANS = "Median: the middle value. Half of these companies are above it, half below."

    /** Under a table wider than the phone: which columns are past the edge. */
    fun swipeFor(hidden: List<String>): String? = when (hidden.size) {
        0 -> null
        1 -> "Swipe the table for ${hidden[0]}."
        else -> "Swipe the table for ${hidden.dropLast(1).joinToString(", ")} and ${hidden.last()}."
    }
    const val THE_MEDIAN = "the median"
    const val THE_CHANGE = "the change"
    fun buildReportFor(ticker: String): String = "Get a Deep Dive on $ticker"
    const val NO_REPORT_CAPTION = "It tells the story behind the numbers."
    /** [form] is one of the kinds of report above. */
    fun openFiling(form: String?): String = "Open the ${(form ?: FORM_ANNUAL).replaceFirstChar { it.lowercase() }} at the SEC"
    const val METRIC = "Number"
    const val PERIOD = "Period"
    const val FILING = "Report"
    const val LATEST_FY = "Latest year"
    const val LATEST_QUARTER = "Latest quarter"
    const val MEDIAN = "Median"
    /** Companies past the table's [max] columns: "Not in the table: AMZN. It fits 5 companies at a time." */
    fun namesLeftOut(tickers: List<String>, max: Int): String =
        "Not in the table: ${tickers.joinToString(", ")}. It fits ${companies(max)} at a time."

    // The same labels as the company page, so a number has one name in the whole app.
    const val ROW_REVENUE = NamesCopy.LABEL_REVENUE
    const val ROW_GROWTH = NamesCopy.LABEL_GROWTH
    const val ROW_GROSS = NamesCopy.LABEL_GROSS
    const val ROW_OPERATING = NamesCopy.LABEL_OPERATING
    const val ROW_FCF = NamesCopy.LABEL_FCF
    /** Signed: negative is net debt. */
    const val ROW_NET_CASH = NamesCopy.LABEL_NET_CASH_SIGNED
    const val ROW_SHARES = NamesCopy.LABEL_SHARES
    const val ROW_DISCIPLINE_SIGNALS = "Value checks that pass"
    const val ROW_FCF_FULL = NamesCopy.LABEL_FCF_ABS
    const val ROW_SHARES_FULL = NamesCopy.LABEL_SHARES_ABS
    const val ROW_DISCIPLINE = "Value checks"
    const val ROW_EPS = CompanyCopy.EPS
    const val ROW_NET_INCOME = NamesCopy.LABEL_NET_INCOME
    const val ROW_NET_MARGIN = "Profit margin"
    const val ROW_CASH = "Cash and securities"
    const val ROW_DEBT = "Debt"
    const val UP = "Up"
    const val DOWN = "Down"
    const val CHANGED = "Changed"
    const val SHOW_CHART = "Show chart"
    const val HIDE_CHART = "Hide chart"
    const val CHART_INDEXED = "Growth"
    const val CHART_SIDE_BY_SIDE = "Amounts"
    /** The chip over the chart: "Chart shows: Sales". */
    fun chartShows(number: String): String = "Chart shows: $number"
    const val CHART_PICK_TITLE = "What the chart shows"
    /** "TSLA grew its sales the most since 2022"; [first] is the first period every line has. */
    fun chartGrewMost(leader: String, number: String, first: String): String =
        "$leader grew its ${inSentence(number)} the most since $first"
    /** "MSFT had the highest operating margin in 2025". */
    fun chartHighest(leader: String, number: String, last: String): String =
        "$leader had the highest ${inSentence(number)} in $last"
    private fun by(quarterly: Boolean) = if (quarterly) "by quarter" else "by fiscal year"
    fun chartNeutral(number: String, quarterly: Boolean = false): String = "$number over the ${if (quarterly) "quarters" else "years"}"
    fun chartIndexedSub(number: String, quarterly: Boolean = false, lines: Int = 2): String =
        "$number ${by(quarterly)}. " + if (lines > 1) "Every line starts at 100, so you see who grew faster" else "The line starts at 100"
    fun chartSideSub(number: String, quarterly: Boolean = false, lines: Int = 2): String =
        "$number ${by(quarterly)}" + if (lines > 1) ", all on the same scale" else ""
    fun chartPercentSub(number: String, quarterly: Boolean = false): String = "$number ${by(quarterly)}, in percent"
    /** Under amounts whose growth cannot be drawn: a line cannot start at 100 from a loss. */
    const val CHART_NO_GROWTH = "There is no growth view here, because one of these numbers is zero or below zero."
    /** In place of a chart that would mislead: amounts in two currencies share no scale, and growth needs amounts above zero. */
    const val CHART_NOT_FAIR =
        "These companies report in different currencies, and one of the numbers is zero or below zero. One chart cannot show them fairly."
    fun chartTooFew(quarterly: Boolean): String =
        "There are not enough ${if (quarterly) "quarters" else "years"} that these companies share to draw a chart."
    /** Under a chart that ends before a period in the table: "The chart ends at Q4 2026, the last quarter all of them have." */
    fun chartEndsAt(last: String, quarterly: Boolean): String =
        "The chart ends at $last, the last ${if (quarterly) "quarter" else "year"} all of them have."
    /** Under the chart: the compared companies it has no line for. */
    fun chartLeftOut(tickers: List<String>, quarterly: Boolean = false): String =
        "Not in the chart: ${tickers.joinToString(", ")}. We do not have this number for enough ${if (quarterly) "quarters" else "years"}."
    /** Under a chart of companies that number their quarters differently. */
    const val CHART_BY_MONTHS =
        "The quarters stand under each other by their months, because these companies number them differently."
    /** "NVIDIA’s Aug to Oct 2026 stands under Jul to Sep 2026, where most of it lies"; not [most]: another quarter is there. */
    fun chartShifted(company: String, months: String, under: String, most: Boolean = true): String =
        "$company’s $months stands under $under, " + if (most) "where most of it lies." else "so that each quarter has its own place."
    fun chartRecounted(names: List<String>, quarterly: Boolean): String =
        "${listed(names)} ${if (names.size == 1) "has" else "have"} since changed how to count sales, for example without a " +
            "part that was sold. The ${if (quarterly) "quarters" else "years"} counted the old way are not in the chart."
    private fun inSentence(number: String): String = number.replaceFirstChar { it.lowercase() }
    /** "A", "A and B", "A, B and C". */
    private fun listed(items: List<String>): String =
        if (items.size < 2) items.joinToString() else "${items.dropLast(1).joinToString(", ")} and ${items.last()}"
    fun chartSource(quarterly: Boolean): String = if (quarterly) "The reports of each company." else "The yearly reports of each company."

    const val DEF_REVENUE = "Everything the company sold in the year."
    const val DEF_REVENUE_QUARTER = "Everything the company sold in the quarter."
    const val DEF_GROWTH = "How much sales changed in a year."
    const val DEF_GROSS = "What is left of sales after the cost of making the products, as a share of sales."
    const val DEF_OPERATING = "What is left of sales after the costs of running the business, as a share of sales."
    const val DEF_FCF = "The cash left after bills and investments, as a share of sales."
    const val DEF_NET_CASH = "Cash and securities minus all debt, at the end of the fiscal year. Below zero means more debt than cash."
    const val DEF_SHARES = "How much the number of shares changed in a year. Fewer shares means each one owns a bigger part of the company."
    const val DEF_DISCIPLINE =
        "How many of the Deep Dive’s value checks pass, out of those it could do. It describes the numbers; it is not a rating."
    const val DERIVE_GROWTH = "Sales ÷ sales of the year before − 1"
    const val DERIVE_GROWTH_QUARTER = "Sales ÷ sales of the same quarter a year earlier − 1"
    const val DERIVE_EPS = "Profit ÷ shares outstanding"
    const val DEF_REVENUE_PERIOD = "Everything the company sold in this period."
    const val DEF_GROWTH_QUARTER = "Sales of the quarter against the same quarter a year earlier."
    const val DEF_FCF_AMOUNT = "The cash left in the period after bills and investments."
    const val DEF_NET_CASH_PERIOD = "Cash and securities minus all debt, at the end of the period. Below zero means more debt than cash."
    const val DEF_SHARES_OUTSTANDING = "How many shares there were at the end of the period."
    const val DEF_EPS = "Profit divided by the number of shares at the end of the period. The company’s own figure can differ a little."
    const val DEF_NET_INCOME = "What is left of sales after every cost, interest and tax."
    const val DEF_NET_MARGIN = "Profit as a share of sales."
    const val DEF_CASH = "Cash and securities at the end of the fiscal year."
    const val DEF_DEBT = "What the company has borrowed, short and long term, at the end of the fiscal year."
    const val DEF_NET_CASH_QUARTER = "Cash and securities minus all debt, at the end of the quarter. Below zero means more debt than cash."
    const val DEF_CASH_QUARTER = "Cash and securities at the end of the quarter."
    const val DEF_DEBT_QUARTER = "What the company has borrowed, short and long term, at the end of the quarter."
    const val DERIVE_FOURTH_QUARTER = "The whole year minus its first nine months"
    const val DERIVE_NET_MARGIN = "Profit ÷ sales"
    const val DERIVE_FCF = "Free cash flow ÷ sales"
    const val DERIVE_NET_CASH = "Cash and securities − total debt"
    const val DERIVE_SHARES = "Shares outstanding ÷ shares of the year before − 1"
    const val DERIVE_DISCIPLINE = "Checks that pass ÷ checks that could be done"
    const val FORM_10K = "10-K"
    const val FORM_10Q = "10-Q"
    /**
     * The company's report, without its form when the payload does not name one: a summary carries none, and a 20-F or
     * 40-F filer's yearly report is not a 10-K (2.4).
     */
    const val FORM_ANNUAL = "Yearly report"
    const val FORM_QUARTERLY = "Quarterly report"
    fun reportKind(annual: Boolean): String = if (annual) FORM_ANNUAL else FORM_QUARTERLY
    /** "Yearly report (10-K)". */
    fun reportKind(annual: Boolean, form: String): String = "${reportKind(annual)} ($form)"

    // ---- Search (5.27)

    const val SEARCH_TITLE = "Search"
    const val SEARCH_LABEL = "Search"
    const val SEARCH_PLACEHOLDER = "A company, or a word from your notes"
    const val GROUP_NAMES = "Your companies"
    const val GROUP_COMPANIES = "Other companies"
    const val GROUP_REPORTS = "Deep Dives"
    const val GROUP_NOTES = "Notes"
    const val RECENT_SEARCHES = "Recent searches"
    const val SEARCH_START = "Find any US company, your Deep Dives and your notes."
    const val SEARCH_START_HOW = "Type a name such as Apple, or a ticker such as AAPL."
    fun searchNoMatch(query: String): String = "Nothing matches “$query”."
    const val SEARCH_NO_MATCH_HOW = "Try a company’s name, a ticker such as AAPL, or a word from one of your notes."
    const val IN_YOUR_NAMES = "You follow it"
    const val SEARCHING = "Searching companies"
    const val CLEAR_SEARCH = "Clear search"
    const val CLEAR_RECENT = "Clear"
    const val SHOW_FEWER = "Show fewer"
    /** Before a note excerpt that starts mid-note. */
    const val EXCERPT_CLIPPED = "… "
    fun showAll(n: Int): String = "Show all ${Fmt.number(n.toLong())}"

    // ---- Results day (5.19; "War Room" in the code)

    const val WAR_ROOM_TITLE = Words.RESULTS_DAY
    fun warRoomEyebrow(ticker: String?): String = if (ticker.isNullOrBlank()) "New results" else "New results · $ticker"
    const val WAR_ROOM_FALLBACK_TITLE = "The company’s new results"
    const val STEP_PRE = "Before"
    const val STEP_LIVE = "Live"
    const val STEP_POST = "After"
    fun updated(ago: String): String = "Updated ${keepTogether(ago)}"
    const val PHASES_KICKER = "Step by step"
    fun phasesHeadline(written: Int, total: Int, closed: Boolean): String = when {
        closed && written >= total -> "All three parts are in"
        // Closed: nothing more is coming.
        closed -> "$written of $total parts were written"
        written <= 0 -> "Nothing written yet"
        else -> "${Fmt.count(written, "part", "parts")} written so far"
    }
    const val PHASES_EMPTY = "This page fills in before, during and after the results."
    const val RELATED_KICKER = "Related"
    fun relatedHeadline(n: Int): String =
        if (n == 1) "1 company these results also say something about" else "${companies(n)} these results also say something about"
    const val OPEN_DEEP_DIVE = Words.OPEN_DEEP_DIVE
    const val OPEN_DEEP_DIVE_CAPTION = "What Thesis wrote about this company"
    const val WAR_ROOM_EMPTY = "No company has a results day right now."
    const val WAR_ROOM_EMPTY_HOW = "This page opens when one of your companies publishes its results. ${Words.ALERTS} tells you when."
    const val WAR_ROOM_FAILED = "the results"
    const val WAR_ROOM_REFRESH_FAILED = "This page couldn’t refresh. What you see may be out of date."
    const val PHASE_COMPLETE = "Complete"
    const val PHASE_IN_PROGRESS = "In progress"
    const val PHASE_SCHEDULED = "Scheduled"
    const val STEP_STATE_DONE = "Done"
    const val STEP_STATE_CURRENT = "Current step"
    const val STEP_STATE_UPCOMING = "Upcoming"
    const val SHOW = "Show"
    const val HIDE = "Hide"
    const val EXPANDED = "Expanded"
    const val COLLAPSED = "Collapsed"

    // ---- Stress test (5.20; "Scenario Stress" in the code)

    const val STRESS_TITLE = Words.STRESS_TEST
    /** Names the company when there is one ("AAPL"), else how many are tested. */
    fun stressDeck(companies: List<String>): String = when (companies.size) {
        0 -> "Choose a company, then pick something that could happen in the economy."
        1 -> "Pick something that could happen in the economy, and see how hard it could hit ${companies.single()}."
        else -> "Pick something that could happen in the economy, and see how hard it could hit ${companies(companies.size)}."
    }
    const val SCENARIOS_KICKER = "What could happen"
    fun scenariosHeadline(n: Int): String = "Pick one of ${Fmt.count(n, "event", "events")}"
    const val SCENARIOS_FAILED = "the events"
    const val NO_SCENARIOS = "There is nothing to test right now."
    const val NO_SCENARIOS_HOW = "The list of events is empty. Try again later."
    const val PICK_SCENARIO = "Pick an event to test"
    const val SELECTED_SCENARIO = "Selected"
    fun runLabel(title: String, companies: List<String>): String =
        "Test ‘$title’ on ${companies.singleOrNull() ?: companies(companies.size)}"
    const val RUN_NEEDS_NAMES = "Choose at least one company to test."
    const val RESULTS_KICKER = "Result"
    /**
     * [scored]: how many companies have a score at all. One without a score was not tested, which is not "no effect":
     * the headline speaks only of the others.
     */
    fun resultsHeadline(topTicker: String?, impacted: Int, total: Int, scored: Int): String = when {
        scored == 0 -> if (total == 1) "No result for this company" else "No result for these companies"
        (impacted == 0 || topTicker == null) && scored < total ->
            "No clear effect on the ${Fmt.count(scored, "company", "companies")} that could be tested"
        impacted == 0 || topTicker == null ->
            if (total == 1) "No clear effect on the company found" else "No clear effect on these companies found"
        scored == 1 -> "This could hit $topTicker"
        else -> "This could hit $topTicker the hardest"
    }
    const val NO_RUN = "No result yet."
    const val NO_RUN_HOW = "Pick an event above, then start the test."
    const val RUN_FAILED = "The test didn’t finish"
    const val KPI_AFFECTED = "Touched at least a little"
    fun ofTotal(n: Int, total: Int): String = "${Fmt.number(n.toLong())} of ${Fmt.number(total.toLong())}"
    /** Under the headline when some companies have no score. */
    fun tested(scored: Int, total: Int): String =
        "${ofTotal(scored, total)} companies could be tested. The rest have no score, so the test says nothing about them."
    const val KPI_CRITICAL = "Hit very hard"
    const val STRESS_SCALE = "From 0 to 100: how hard this could hit the company. Lower is better."
    fun stressSource(asOf: String): String = "Stress test of $asOf"
    const val BY_NAME = "Company by company"
    /** How many companies show some or high stress. The test looks at their numbers, not at a thesis. */
    fun byNameHeadline(stressed: Int, allTested: Boolean = true): String = when (stressed) {
        0 -> if (allTested) "No company shows clear stress" else "No tested company shows clear stress"
        1 -> "1 company shows clear stress"
        else -> "${companies(stressed)} show clear stress"
    }
    /** A row's evidence count: "1 source", "2 sources". */
    fun sourcesCount(n: Int): String = Fmt.count(n, "source", "sources")
    fun openName(ticker: String): String = "Open $ticker"
    const val NO_EVIDENCE = "No linked sources for this company."
    const val GUARDRAILS_KICKER = "What to watch"
    fun guardrailsHeadline(n: Int): String = "${Fmt.count(n, "thing", "things")} worth watching after this test"
    const val BREAK_LIKELY = "High stress"
    const val BREAK_POSSIBLE = "Some stress"
    const val BREAK_UNLIKELY = "Low stress"
    const val TABLE_TICKER = "Company"
    const val TABLE_SCORE = "Stress score (0 to 100, lower is better)"
    const val TABLE_IMPACT = "How hard"
    const val TABLE_BREAK = "Stress level"
    const val STRESS_CHART_TITLE = "Stress score"
    const val RUN_DEGRADED = "Some companies were not read yet or lack a number, so they have no score. Start the test again in a minute."
    const val RUN_STALE = "This test didn’t finish. You are looking at the previous one."
    const val EVIDENCE = "Source"
    fun impactWord(raw: String?): String = when (raw?.trim()?.lowercase()) {
        "critical" -> KPI_CRITICAL
        "high" -> "Hit hard"
        "elevated" -> "Hit"
        "watch" -> "Touched a little"
        "none" -> "Hardly touched"
        else -> humanize(raw) ?: Fmt.NOT_COMPUTED
    }
    /** Older runs put the ticker in the condition too; it is said once. */
    fun guardrailLine(ticker: String, condition: String): String = "$ticker: ${condition.removePrefix("$ticker:").trim()}"

    /** A raw enum word ("thesis_drift", "AT_RISK") as sentence-case text ("Thesis drift", "At risk"). */
    fun humanize(raw: String?): String? {
        val words = raw?.trim()?.replace('_', ' ')?.replace('-', ' ')?.lowercase()?.ifBlank { null } ?: return null
        return words.replaceFirstChar { it.uppercase() }
    }
}
