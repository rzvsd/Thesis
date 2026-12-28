package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/**
 * Copy for Companies (the list), the company page and the Notes view (docs/app-redesign/DESIGN-DIRECTION.md 5.10, 5.11, 5.28). Sentence case,
 * typographic apostrophes (U+2019), no SPEC banned words, no em dashes, no exclamation marks. Numbers go through
 * [Fmt]; the screens pass in what they already formatted (dates, ages).
 */
object NamesCopy {

    // ---- Names (5.10)

    const val TITLE = Words.COMPANIES
    const val SEGMENT_BOARD = "List"
    const val SEGMENT_NOTES = "Notes"
    val segments: List<String> = listOf(SEGMENT_BOARD, SEGMENT_NOTES)

    /** The generated lede: "12 companies · 2 changed since your last visit". */
    fun boardLede(count: Int, changed: Int, hasVisited: Boolean): String? {
        if (count == 0) return null
        val companies = companies(count)
        if (!hasVisited) return companies
        val tail = when (changed) {
            0 -> "none changed since your last visit"
            else -> "${Fmt.number(changed.toLong())} changed since your last visit"
        }
        return "$companies · $tail"
    }

    private fun companies(n: Int): String = Fmt.count(n, "company", "companies")

    const val SORT = "Sort"
    const val SORT_TITLE = "Sort your companies"
    const val DENSITY_TO_COMPACT = "Show compact rows"
    const val DENSITY_TO_COMFORTABLE = "Show comfortable rows"
    const val COMPARE = Words.COMPARE_COMPANIES
    const val MORE = "More"
    /** TalkBack's name for a row's three dots and for its long press; both open the same sheet. */
    fun moreFor(company: String): String = "More for $company"
    const val IMPORT_CSV = "Import a list (CSV file)"
    const val REFRESH = "Refresh"

    // Filters: each names its data source in NamesScreen.kt (boardFilterCounts).
    const val FILTER_ALL = "All"
    const val FILTER_CHANGED = "Changed"
    /** Counts companies whose thesis state is unfavourable; the server's only such state is "weakened" (monitor.ts). */
    const val FILTER_AT_RISK = "Weaker"
    const val FILTER_EARNINGS = "Results soon"
    const val FILTER_NOTES = "With notes"

    // Sort options (5.10 item 6; the default is state severity).
    const val SORT_STATE = "State, weakest first"
    const val SORT_SCORE = "${Words.THESIS_SCORE}, lowest first"
    const val SORT_AGE = "Oldest Deep Dive first"
    const val SORT_TICKER = "Ticker, A to Z"

    // Add a company (5.10 item 4).
    const val FIELD_LABEL = "Add a company"
    const val FIELD_PLACEHOLDER = "Ticker, for example AAPL"
    const val FOLLOW = "Follow"
    fun alreadyFollowed(ticker: String): String = "$ticker is already on your list."
    /** Phone test N-04: suggest tickers the server's registry is sure to hold (NYSE/NASDAQ common stock). */
    const val INVALID_TICKER = "Use a ticker such as AAPL or MSFT."
    /** Phone re-test N-05: the server knows no such NYSE/NASDAQ ticker ("ZZZZZ" used to vanish with no word). */
    fun unknownTicker(ticker: String): String = "We couldn't find $ticker. Check the ticker, for example AAPL."

    // States.
    const val EMPTY_BOARD = "Follow a company to start your list"
    const val EMPTY_BOARD_HOW = "Type its ticker above. That is the short code your broker shows, such as AAPL for Apple. " +
        "A company you get a Deep Dive of is added by itself. " +
        "Its latest Deep Dive, alerts and your notes are then kept here."
    const val ERROR_SUBJECT = "your companies"
    const val EMPTY_CHANGED = "Nothing changed since your last visit"
    const val EMPTY_AT_RISK = "None of your companies reads Weaker"
    const val EMPTY_EARNINGS = "No results are due in the next 14 days"
    const val EMPTY_NOTES_FILTER = "None of your companies has a note yet"
    const val EMPTY_FILTER_HOW = "Pick All to see every company."

    // Rows. One no-report phrase on every surface: row line 2, the compact caption, compare selection, Name's badge.
    const val NO_REPORT = "No Deep Dive yet"
    /** The small label on a row without one; a tap gets it. */
    const val GET_REPORT = Words.GET_DEEP_DIVE
    fun getReportFor(company: String): String = "$GET_REPORT of $company"
    /** The state of a company that has a Deep Dive but no thesis score yet (phone test T-03, N-02). */
    const val NOT_SCORED = "Not scored yet"

    /** Line 2 of a row whose state changed since the last visit: "Holds up → Weaker, Tue". */
    fun stateChange(from: String, to: String, whenText: String?): String =
        if (whenText.isNullOrBlank()) "$from → $to" else "$from → $to, $whenText"

    /** Score caption since the last visit (#11): "+4 since Tue", "−9 since 12 Nov". */
    fun scoreSince(change: String, since: String): String = "$change since $since"

    /** The Deep Dive's age under the score when there is no earlier reading: "from 4 days ago", "from 30 Sep". */
    fun reportOn(age: String): String = "from $age"

    /**
     * Line 2 of a row says its state in words before the reason (phone test N-03: the coloured square alone did not
     * say it): "Holds up · Margins holding", "Not scored yet · Deep Dive · 2026".
     */
    fun stateLine(state: String?, rest: String?): String =
        listOfNotNull(state, rest).filter { it.isNotBlank() }.distinct().joinToString(" · ")

    /** The thesis score as a row says it, never a bare number: "Score 72". */
    fun scoreWord(score: String): String = "Score $score"

    /** The caption under a row's last close: the day's change and the close's trading day, "+1.2% · Mon". */
    fun dayChange(change: String, day: String): String = "$change · $day"

    /** The caption under a last close with no earlier close to compare: "Close · Mon". */
    fun closeOn(day: String): String = "Close · $day"

    /** Name's score tile when the score did not move since the last visit (rows show no caption then): "Unchanged since Sat". */
    fun unchangedSince(on: String): String = "Unchanged since $on"

    /** A day said briefly in rows: "today", then the weekday within the week, then the date. */
    const val TODAY = "today"

    /** A count badge: alerts created since the last visit to the list. */
    fun newAlerts(n: Int): String = "${Fmt.number(n.toLong())} new"

    /** The same count in words before a narrow row's second line. */
    fun withNewAlerts(n: Int, line2: String?): String =
        listOfNotNull("${Fmt.number(n.toLong())} new ${if (n == 1) "alert" else "alerts"}", line2).joinToString(" · ")

    // Context sheet (5.10 item 7).
    const val OPEN_REPORT = Words.OPEN_DEEP_DIVE
    const val BUILD_REPORT = Words.GET_DEEP_DIVE
    const val WRITE_NOTE = "Write a note"
    const val COMPARE_WITH = "Compare with…"
    const val WAR_ROOM = Words.RESULTS_DAY
    const val REMOVE = "Remove from your list"
    fun removeTitle(ticker: String): String = "Remove $ticker from your list?"
    const val REMOVE_BODY =
        "You will get no more alerts about it. Its Deep Dives stay in Research and your notes stay in Notes."
    const val REMOVE_CONFIRM = "Remove"
    fun removed(ticker: String): String = "Removed $ticker from your list"
    fun added(ticker: String): String = "Added $ticker to your list"
    const val UNDO = "Undo"

    // Compare selection (5.10 item 8).
    const val COMPARE_PICK = ResearchSetupCopy.PICK_LIMIT
    fun compareSelected(n: Int): String = "${companies(n)} selected"
    fun compareRun(n: Int): String = if (n < 2) COMPARE else "Compare ${companies(n)}"
    const val COMPARE_MAX = "You can compare up to 5 companies."
    const val CANCEL = "Cancel"

    // CSV import (5.10 item 9).
    const val IMPORT_TITLE = "Import your list"
    const val IMPORT_BODY = "Pick a CSV file, a simple table from Excel or your bank. It needs a column with the ticker and one with " +
        "the number of shares; what you paid is optional. Thesis follows every company in it and saves the tickers, the number of shares and what you paid. " +
        "Nothing connects to your bank or broker."
    const val IMPORT_PICK = "Choose a CSV file"
    const val IMPORT_PICK_AGAIN = "Choose another file"
    const val IMPORT_PROGRESS = "Reading the file and following its companies"
    const val IMPORT_UNREADABLE = "Couldn’t read that file. Pick a CSV under 512 KB."
    const val IMPORT_FAILED = "The import did not finish."
    fun importResult(imported: Int, skipped: Int): String =
        if (skipped == 0) "Imported ${Fmt.number(imported.toLong())}" else "Imported ${Fmt.number(imported.toLong())}, skipped ${Fmt.number(skipped.toLong())}"
    fun importFollowed(tickers: List<String>): String? =
        tickers.takeIf { it.isNotEmpty() }?.let { "Now following ${it.joinToString(", ")}." }
    fun importRows(rows: Int): String = "${Fmt.count(rows, "row", "rows")} in the file."
    fun showSkipped(n: Int): String = "Show ${Fmt.count(n, "skipped row", "skipped rows")}"
    const val HIDE_SKIPPED = "Hide skipped rows"
    fun rowError(line: Int, ticker: String?, message: String): String =
        if (ticker.isNullOrBlank()) "Line ${Fmt.number(line.toLong())} · $message" else "Line ${Fmt.number(line.toLong())} · $ticker · $message"

    // ---- Notes view (5.28)

    /** The Notes view's meta line, in the place the board's "As of" sits: "Last note 2 days ago". */
    fun notesMeta(whenText: String): String = "Last note $whenText"

    fun notesLede(tickers: Int, notes: Int): String =
        if (notes == 0) "No notes yet" else "${Fmt.count(notes, "note", "notes")} on ${companies(tickers)}"
    const val NOTES_FILTER = "Filter notes"
    const val NOTES_EMPTY = "Notes you write on a company or a Deep Dive are kept here."
    const val NOTES_EMPTY_HOW = "Open a company and write why you own it or watch it."
    fun notesNoMatch(query: String): String = "No notes match “${query.trim()}”"
    const val NOTES_NO_MATCH_HOW = "Try a ticker or another word from the note."
    const val EXPORT_NOTES = "Export my notes"
    fun earlierNotes(n: Int): String? = if (n <= 0) null else Fmt.count(n, "earlier note", "earlier notes")

    // ---- Name (5.11)

    fun nameEyebrow(ticker: String, following: Boolean): String =
        if (following) "$ticker · On your list" else "$ticker · Not followed"
    /** The follow toggle's label when off; its state is also said by [FOLLOWING] / [NOT_FOLLOWING]. */
    fun follow(ticker: String): String = "Follow $ticker"

    /** The follow toggle's label when on, as on the report bar (phone re-test R-2: a followed name read "Follow"). */
    fun following(ticker: String): String = "Following $ticker"
    const val FOLLOWING = "On your list"
    const val NOT_FOLLOWING = "Not followed"
    const val COPY_FIGURES = "Copy figures as table"
    const val COPIED = "Copied as a table"
    fun couldNotLoad(ticker: String): String = KitCopy.couldNotLoad(ticker)

    /** State caption next to the badge: "Was Holds up on Sat" or "Same as on 21 Nov" (days as in rows). */
    fun wasState(previous: String, on: String): String = if (on == TODAY) "Was “$previous” earlier today" else "Was “$previous” on $on"
    fun stateSteadySince(on: String): String = "Same as on $on"

    // The server's fixed reasons in the app's words (screens/NameReading.kt).
    const val REASON_BOTH_WAYS = "Some facts support the story and some speak against it."

    /** Reasons that only say the check has no answer (`unclearReason` in _lib/words.ts, and its older wording). Never shown. */
    val REASONS_WITHOUT_ANSWER = setOf(
        "The evidence is too old or too thin to confirm the thesis.",
        "The Deep Dive is too old to say if the story still holds up.",
        "The numbers in the Deep Dive are too old to say if the story still holds up.",
        "The Deep Dive has too little to go on to say if the story holds up.",
    )
    const val REASON_WARNING_LINE = "A warning line was crossed recently"

    // KPI tiles.
    const val KPI_SCORE = Words.THESIS_SCORE
    /** Under the tiles: what the thesis score is, and which way is good. */
    const val SCORE_LINE = "The thesis score comes from the latest Deep Dive and runs from 0 to 100. " + Words.THESIS_SCORE_MEANS
    const val KPI_FRESHNESS = "How recent"
    const val KPI_ALERTS = "Alerts since your last visit"
    const val KPI_ALERTS_ALL = "Alerts on this company"
    const val KPI_EARNINGS = "Next results"
    const val EARNINGS_UNDATED = Words.NOT_YET
    const val EARNINGS_UNDATED_WHY = "Today shows the expected date when there is one"
    const val SCALE_100 = "on a scale of 0 to 100"
    fun since(on: String): String = "since $on"
    fun vs(on: String): String = "vs $on"
    const val FROM_WAR_ROOM = "from ${Words.RESULTS_DAY}"
    const val FROM_ALERT = "from an alert"
    const val SEE_ALERTS = "See alerts"
    const val LAST_VISIT = "Your last visit"

    // Freshness words (server freshness_state).
    fun freshnessWord(state: String?): String = when (state?.trim()?.lowercase()) {
        "current", "fresh" -> "Up to date"
        "aging" -> "Getting old"
        "stale" -> "Out of date"
        "triggered" -> "Needs a look"
        else -> Fmt.NOT_COMPUTED
    }

    // From the company's reports (5.11 item 4).
    const val FILINGS_KICKER = "From the company’s reports"
    fun filingsHeadline(period: String, revenue: String?, growth: String?, grew: Boolean?): String = when {
        revenue == null -> "No yearly figures in the Deep Dive"
        growth == null || grew == null -> "Sales were $revenue in $period"
        grew -> "Sales grew $growth to $revenue in $period"
        else -> "Sales fell $growth to $revenue in $period"
    }
    fun filingsDeck(period: String, prior: String?): String =
        if (prior == null) "Yearly figures for $period, from the latest Deep Dive." else "Yearly figures, $period compared with $prior, from the latest Deep Dive. Tap a figure for its source."
    const val SHOW_YEARS = "Show the last 4 years"
    const val HIDE_YEARS = "Hide the years"
    const val COPY_TABLE = "Copy as table"
    const val LABEL_REVENUE = "Sales"
    const val LABEL_GROWTH = "Sales growth"
    const val LABEL_CASH = "Cash and securities"
    const val LABEL_DEBT = "Total debt"
    const val LABEL_GROSS = "Gross margin"
    const val LABEL_OPERATING = "Operating margin"
    const val LABEL_FCF = "Free cash flow margin"
    const val LABEL_NET_CASH = "Net cash"
    /** Net cash below zero is called what a finance reader calls it, with the absolute value. */
    const val LABEL_NET_DEBT = "Net debt"
    /** The years table's signed row: one line across years whose sign may change. */
    const val LABEL_NET_CASH_SIGNED = "Net cash (debt)"
    const val LABEL_SHARES = "Share count change"
    const val LABEL_NET_INCOME = "Profit"
    const val LABEL_FCF_ABS = "Free cash flow"
    const val LABEL_SHARES_ABS = "Shares outstanding"
    fun labelFor(metric: String, period: String): String = "$metric, $period"
    /** A figure's earlier value as its reference: "vs $416B in 2025" (Sales, Net cash, Net debt tiles). */
    fun priorValue(prior: String, period: String): String = "vs $prior in $period"
    const val TABLE_METRIC = "Number"

    // Report card (5.11 item 5).
    const val DEEP_DIVE = Words.DEEP_DIVE
    fun reportEyebrow(period: String?): String = if (period.isNullOrBlank()) DEEP_DIVE else "$DEEP_DIVE · $period"
    fun reportBuilt(period: String?, date: String?): String = when {
        period != null && date != null -> "Made on $date from the $period report. There is one Deep Dive for each report."
        date != null -> "Made on $date. There is one Deep Dive for each report."
        else -> "There is one Deep Dive for each report."
    }
    fun noReportTitle(ticker: String): String = "No Deep Dive for $ticker yet"
    const val NO_REPORT_BODY = "A Deep Dive reads the company’s latest reports and explains them in plain words. It takes a few minutes."

    // Your notes (5.11 item 6).
    const val NOTES_KICKER = "Your notes"
    /**
     * The section's conclusion: which report carries the latest note ("Last written on the 2026 Deep Dive"), so a
     * newest Deep Dive without a note reads at a glance: by its period, else its date.
     */
    fun notesHeadline(written: Boolean, filing: String?, date: String?): String = when {
        !written -> "Nothing written yet"
        filing != null -> "Last written on the $filing Deep Dive"
        date != null -> "Last written on the Deep Dive of $date"
        else -> "Last written on an earlier Deep Dive"
    }
    /** The deck: the count, then the spec's caption. */
    fun notesDeck(notes: Int, reports: Int): String {
        val count = if (notes == 0) null else if (reports <= 1) Fmt.count(notes, "note", "notes") else
            "${Fmt.count(notes, "note", "notes")} across ${Fmt.count(reports, "Deep Dive", "Deep Dives")}"
        return listOfNotNull(count?.let { "$it." }, NOTES_CAPTION).joinToString(" ")
    }
    const val NOTES_CAPTION = "One note for each Deep Dive. Earlier notes stay here."

    // Earnings (5.11 item 7).
    fun earningsOn(date: String): String = "Results on $date"
    const val EARNINGS_KICKER = "Results"
    const val WAR_ROOM_LIVE = "Results day is live"
    /** A War Room in its earnings window that no alert has dated yet. */
    const val EARNINGS_WINDOW_UNDATED = "Results are due soon, no date yet"
    const val WAR_ROOM_CAPTION = "Follows the results call and the company’s report. Updated once a day around the results."

    // Timeline (5.11 item 8).
    const val JOURNAL_KICKER = Words.TIMELINE
    const val JOURNAL_EMPTY = "Nothing recorded yet"
    /** The timeline's conclusion when its entries carry the state: "Holds up since 31 Jul". */
    fun journalHeld(state: String, since: String): String = "$state since $since"
    /** Otherwise the latest entry leads, and the deck counts: "Latest of 3 entries since 31 Jul." */
    fun journalDeck(n: Int, since: String?): String =
        if (since == null) "${Fmt.count(n, "entry", "entries")}." else
            "Latest of ${Fmt.count(n, "entry", "entries")} since $since."
    fun journalHeldDeck(n: Int, latest: String): String = "${Fmt.count(n, "entry", "entries")}, the latest $latest."
    fun journalEvent(type: String): String = when (type.trim().lowercase()) {
        "report", "deep_dive", "report_generated" -> DEEP_DIVE
        "alert", "alert_created" -> "Alert"
        "war_room", "earnings" -> WAR_ROOM
        "opposite_case" -> "The other side"
        "note", "note_saved" -> "Note"
        else -> type.replace('_', ' ').trim().replaceFirstChar { it.uppercase() }.ifBlank { "Event" }
    }

    // Reports (5.11 item 9).
    const val REPORTS_KICKER = "Deep Dives"
    /** The conclusion: when the latest was built and how many came before ("Latest made 2 Nov, 1 earlier"). */
    fun reportsHeadline(n: Int, latest: String?): String = when {
        n == 0 -> "None opened yet"
        latest == null -> Fmt.count(n, "Deep Dive", "Deep Dives") + " opened"
        n == 1 -> "One so far, made $latest"
        else -> "Latest made $latest, ${Fmt.number((n - 1).toLong())} earlier"
    }
    const val REPORTS_CAPTION = "The ones you have opened, newest first."
    /** Like-for-like only (5.18): an annual report compares with an annual one, a quarter with a quarter. */
    const val PICK_LIKE = "Pick two of the same kind: two on full years or two on quarters."
    fun reportsEmpty(ticker: String): String = "You have not opened a Deep Dive on $ticker yet."
    const val COMPARE_TWO = "Compare two"
    const val PICK_TWO = "Pick two Deep Dives to compare."
    const val COMPARE_REPORTS = "Compare these two"
    fun reportRow(date: String): String = "Deep Dive · $date"
    const val WITH_NOTE = "Your note"
    const val PREVIOUS_REPORT = "Previous Deep Dive"
    /** The Source line of a score taken from a Deep Dive: "Deep Dive on the 2026 report". */
    fun reportSource(period: String?): String = if (period.isNullOrBlank()) DEEP_DIVE else "$DEEP_DIVE on the $period report"
    fun builtOn(date: String): String = "made $date"
    const val CHANGE_UP = "Up"
    const val CHANGE_DOWN = "Down"
    const val CHANGE_MIXED = "Mixed"
    const val CHANGE_WATCH = "Watch"

    // Pager (4.5).
    fun pagerCaption(position: Int, count: Int): String = "$position of $count"
    const val NEXT_NAME = "Next company"
    fun pagerSpoken(position: Int, count: Int): String = "Company $position of $count. Swipe sideways for the next one."
    const val PREVIOUS_NAME = "Previous company"
}
