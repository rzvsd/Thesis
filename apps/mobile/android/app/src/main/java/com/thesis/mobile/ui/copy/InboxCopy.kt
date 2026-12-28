package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/*
 * Copy of WP-F's two screens (docs/app-redesign/DESIGN-DIRECTION.md 5.9 and 5.21): Alerts and Market pressure.
 * Sentence case, product vocabulary, no SPEC banned words, no em dashes, typographic apostrophes (U+2019).
 * Numbers go through Fmt.
 */

/** The Alerts tab (5.21). */
object InboxCopy {
    const val TITLE = Words.ALERTS

    /** The header lede: what is new since the last visit (client-side, `lastInboxVisitAt`). */
    fun newSinceLastVisit(newCount: Int): String =
        if (newCount == 0) {
            "Nothing new since your last visit"
        } else {
            "${Fmt.number(newCount.toLong())} new since your last visit"
        }

    /** The lede when no visit has been recorded yet. */
    fun total(count: Int): String = "${Fmt.count(count, "alert", "alerts")}, newest first"

    const val MARK_ALL_SEEN = "Mark all as seen"

    /**
     * The titles the server wrote until 25 December 2026 ("Contrarian alert: AAPL"), in the app's words: alerts from
     * before keep them. Since then the server writes the app's words itself (`_lib/evaluators/util.ts`). Only an exact
     * match changes; any other title is shown as it comes.
     */
    fun title(raw: String): String {
        val text = raw.trim()
        SERVER_TITLES[text]?.let { return it }
        WARNING_LINE.matchEntire(text)?.let { return "${it.groupValues[1]}: warning line crossed" }
        val ticker = text.substringAfterLast(": ", "")
        val label = SERVER_TITLES[text.substringBeforeLast(": ")]
        return if (label != null && TICKER.matches(ticker)) "$label: $ticker" else raw
    }

    private val SERVER_TITLES: Map<String, String> = mapOf(
        "Contrarian alert" to AccountCopy.FAMILY_PRICE,
        "Earnings War Room" to Words.RESULTS_DAY,
        "Earnings preview" to AccountCopy.FAMILY_RESULTS_SOON,
        "Cross-name alert" to AccountCopy.FAMILY_RELATED,
        "Weekly digest" to "${Words.YOUR_WEEK} is ready",
        "Morning briefing" to AccountCopy.FAMILY_THIS_MORNING,
        "Your Pulse is ready" to "${TodayPageCopy.MARKETS} is ready",
    )
    private val WARNING_LINE = Regex("(\\S+) kill switch fired")
    private val TICKER = Regex("[A-Z0-9][A-Z0-9.-]*")

    /**
     * The row's title when line 1 already names [ticker] (rubric V3, no kicker and headline in the same words): a
     * leading "NVDA " and a trailing " for TSLA" / " on TSLA" go ("NVDA thesis drifted on data center margin" reads
     * "Thesis drifted on data center margin"). The full title stays in the alert's sheet; both go through [title]. A title that would be left
     * empty, or that names the ticker only in passing ("NVDA’s margin"), is kept as written.
     */
    fun rowTitle(title: String, ticker: String?): String {
        val symbol = ticker?.trim()?.ifBlank { null } ?: return title(title)
        val escaped = Regex.escape(symbol)
        // "… for AAPL", "… on AAPL", and "…: AAPL" (titles made by notificationTitle(type, ticker)).
        val trailing = Regex("(?:\\s+(?:for|on)\\s+|\\s*:\\s*)$escaped\\.?$", RegexOption.IGNORE_CASE)
        val leading = Regex("^$escaped(?:\\s*[:\u00B7-])?\\s+", RegexOption.IGNORE_CASE)
        var out = title(title).trim().replace(trailing, "")
        leading.find(out)?.let { match -> out = out.substring(match.range.last + 1).replaceFirstChar { it.uppercase() } }
        return out.trim().ifBlank { title }
    }

    /** The filter chip that shows every category. */
    const val ALL = "All"

    /** Category labels, keyed by the alert's category key (never by English labels). */
    fun category(key: String): String = when (key) {
        "thesis_drift" -> "Thesis"
        "earnings" -> "Results"
        "briefing" -> "Summaries"
        "macro" -> Words.MARKET_PRESSURE
        "pulse" -> TodayPageCopy.MARKETS
        "system" -> "Other"
        else -> humanize(key)
    }

    /**
     * Notification families, as the rows, the Turn off dialog and the snackbar name them: the same words as the
     * toggles in Settings, Notifications, so a quiet or a turned-off type is found there under its own name.
     */
    fun family(type: String): String = AccountCopy.notificationFamily(type.trim().lowercase())

    // ---- Day headers (the eyebrow sets them in capitals)

    const val TODAY = "Today"
    const val YESTERDAY = "Yesterday"

    /** Alerts without a readable time, at the end of the list. */
    const val UNDATED = "Earlier"

    // ---- Row detail

    const val OPEN = "Open"
    fun openName(ticker: String): String = "Open $ticker"
    const val OPEN_WAR_ROOM = "Open ${Words.RESULTS_DAY}"
    const val OPEN_REPORT = Words.OPEN_DEEP_DIVE
    const val OPEN_PULSE = "Open ${TodayPageCopy.MARKETS}"
    const val OPEN_DIGEST = "Open ${Words.YOUR_WEEK}"

    const val USEFUL = "Useful"
    const val NOT_USEFUL = "Not useful"
    const val FEEDBACK_GROUP = "Was this alert useful"

    const val MORE_ACTIONS = "More actions"
    const val QUIET_24H = "Quiet for 24 hours"
    const val TURN_OFF_TYPE = "Turn off this kind"

    /** "Why you got this" caption prefix is the server's own reason text; this labels it for TalkBack. */
    const val REASON = "Reason"

    fun quietSince(relative: String): String = "Quiet since $relative"

    /** The type's quiet end, as Settings shows it ("14:30, 26 Nov"). */
    fun quietUntil(formatted: String): String = "Quiet until $formatted"

    // ---- Quiet and turn off (undo snackbar)

    const val QUIETED = "Alerts like this are quiet for 24 hours"
    const val UNDO = "Undo"
    fun turnedOff(family: String): String = "“$family” alerts are off"
    fun turnOffTitle(family: String): String = "Turn off “$family” alerts?"
    const val TURN_OFF_BODY = "Thesis won’t send alerts of this kind. You can turn them on again in ${Words.SETTINGS}, under Notifications."
    const val TURN_OFF_CONFIRM = "Turn off"
    const val CANCEL = "Cancel"

    /** Quiet alerts are kept out of the list but never lost: the footer offers them. */
    fun quietHidden(count: Int): String = "${Fmt.count(count, "quiet alert", "quiet alerts")} hidden"
    fun quietShown(count: Int): String = "${Fmt.count(count, "quiet alert", "quiet alerts")} shown"
    const val SHOW_QUIET = "Show"
    const val HIDE_QUIET = "Hide"

    // ---- States

    const val EMPTY = "No alerts yet."
    const val EMPTY_HOW = "This page tells you when a company you follow publishes a report and when its thesis changes."

    /** Every alert in the ledger is quiet: the footer below offers them. */
    const val ALL_QUIET = "All your alerts are quiet for now."
    const val ALL_QUIET_HOW = "Quiet alerts come back after 24 hours. Show them below."
    fun filteredEmpty(category: String): String = "No alerts under “$category”."
    const val FILTERED_EMPTY_HOW = "There are alerts of other kinds."
    const val SHOW_ALL = "Show all alerts"

    /** Name's "See alerts" opened Alerts on one ticker that has none (they may have been cleared since). */
    fun noAlertsFor(ticker: String): String = "No alerts for $ticker."
    const val NO_ALERTS_FOR_HOW = "You see an alert here when it publishes a report."

    /** The ticker chip's spoken label: the chip shows the ticker with a close mark. */
    fun removeTickerFilter(ticker: String): String = "$ticker alerts only. Remove filter"
    const val LOAD_SUBJECT = "your alerts"
    const val REFRESH_FAILED = "Couldn’t refresh your alerts. These are the ones already loaded."

    /** "thesis_drift" -> "Thesis drift". */
    fun humanize(key: String): String =
        key.trim().replace('_', ' ').replace('-', ' ').lowercase().replaceFirstChar { it.uppercase() }
}

/** Market pressure (5.9). The three level words come from `macroStressLabel` (Semantic.kt) only. */
object MacroStressCopy {
    const val TITLE = Words.MARKET_PRESSURE

    /**
     * Header eyebrow ("MARKET PRESSURE · AS OF 24 NOV" once the eyebrow sets it in capitals). "as of" and the date
     * are joined by non-breaking spaces, so a narrow line wraps before "AS OF", never leaving "NOV" alone.
     */
    fun eyebrow(asOf: String?): String = if (asOf == null) TITLE else "$TITLE · as\u00A0of\u00A0$asOf"

    /** The lead clause of the header sentence: "Market pressure is Normal". */
    fun leadClause(label: String): String = "$TITLE is $label"

    /** The rest of the header sentence: "and rose 6 points this week." */
    fun changeClause(delta: Double, basis: String): String {
        val points = kotlin.math.abs(delta).let { Math.round(it) }
        val unit = if (points == 1L) "point" else "points"
        return when {
            kotlin.math.abs(delta) < 0.5 -> "and stayed the same $basis."
            delta > 0 -> "and rose $points $unit $basis."
            else -> "and fell $points $unit $basis."
        }
    }

    const val THIS_WEEK = "this week"
    fun since(date: String): String = "since $date"
    const val VS_WEEK_AGO = "vs 7 days ago"
    fun versus(date: String): String = "vs $date"
    const val FIRST_READING = "First score, nothing to compare it with yet"

    const val OF_100 = "of 100"
    const val INFO = "What the score measures"

    /** Under the score: what it is, which way it goes, and that it is not about the person's companies. */
    const val SCORE_LINE = "How much pressure interest rates, prices, jobs, nervous markets and a strong dollar put on the US " +
        "economy and the whole market. Higher means more pressure. It is not about your companies."

    /** The range segments; "Max" starts in February 2007. */
    val RANGES: List<String> = listOf("30D", "90D", "1Y", "Max")
    fun rangeSpoken(days: Int): String = "Last $days days"

    /** The history starts inside the range: "since 20 Nov, 4 scores" (scores, not days: there can be gaps). */
    fun dataSince(date: String, readings: Int): String = "since $date, ${Fmt.count(readings, "score", "scores")}"
    fun rangeSpokenSince(date: String, readings: Int): String = dataSince(date, readings).replaceFirstChar { it.uppercase() }

    // ---- Trend chart

    fun chartTitle(from: Double, to: Double, days: Int): String = chartTitleOver(from, to, "over $days days")

    /** "Market pressure stayed at 55 since 20 Nov, 4 scores". */
    fun chartTitleSince(from: Double, to: Double, date: String, readings: Int): String =
        chartTitleOver(from, to, dataSince(date, readings))

    /** The long ranges name their first day: "Market pressure rose from 44 to 62 since Feb 2007". */
    fun chartTitleFrom(from: Double, to: Double, date: String): String = chartTitleOver(from, to, "since $date")
    const val ONE_A_WEEK = "one score a week"
    const val ONE_A_MONTH = "one score a month"
    fun chartSubtitleFrom(date: String, pace: String): String = "Score 0 to 100, higher is more pressure, since $date, $pace"

    private fun chartTitleOver(from: Double, to: Double, span: String): String {
        val a = Fmt.score(from)
        val b = Fmt.score(to)
        return when {
            kotlin.math.abs(to - from) < 0.5 -> "$TITLE stayed at $b $span"
            to > from -> "$TITLE rose from $a to $b $span"
            else -> "$TITLE fell from $a to $b $span"
        }
    }

    fun chartTitleOne(value: Double): String = "One score so far: ${Fmt.score(value)}"
    fun chartSubtitle(days: Int): String = "Score 0 to 100, higher is more pressure, last $days days"
    fun chartSubtitleSince(date: String, readings: Int): String =
        "Score 0 to 100, higher is more pressure, ${dataSince(date, readings)}"
    const val CHART_SOURCE = "Worked out by Thesis from official numbers"
    const val SERIES = TITLE
    const val TABLE_DATE = "Date"
    const val TABLE_SCORE = "Score"
    const val TABLE_CHANGE = "Change, points"
    /** "Copy scores as table" headers: the unit in the label, as the compare tables copy theirs. */
    const val TSV_SCORE = "Score (0 to 100)"
    const val TSV_CHANGE = "Change (points)"
    const val COPY_TABLE = "Copy scores as table"
    const val COPIED = "Scores copied"

    /** The readout's change, from the window's first reading: "+22 points since 30 Oct". */
    fun changeSinceStart(change: String, startDate: String): String = "$change since $startDate"

    // ---- Factors

    const val FACTORS_KICKER = "What drives it"
    fun didMostOfTheRise(label: String): String = "$label did most of the rise"
    fun didMostOfTheFall(label: String): String = "$label did most of the fall"
    fun carriesMost(label: String): String = if (label.endsWith("dollar")) "$label presses the most" else "$label press the most"
    fun carryMost(labels: String): String = "$labels press the most"

    /** Parts that tie: "Interest rates and Prices", or "3 parts" for more than two. */
    fun jointly(labels: List<String>): String =
        if (labels.size == 2) "${labels[0]} and ${labels[1]}" else Fmt.count(labels.size, "part", "parts")
    const val EVEN_PRESSURE = "All parts show the same pressure"
    const val NO_FACTORS = "No official numbers yet"
    fun changeSince(date: String): String = "Change since $date"
    fun sources(names: List<String>): String = "Source: ${names.joinToString(", ")}"

    const val PRESSURE_HIGH = "high pressure"
    const val PRESSURE_MEDIUM = "normal pressure"
    const val PRESSURE_LOW = "low pressure"

    /** Spoken row: "Interest rates. What the US government pays to borrow. … 98 of 100, high pressure, +1 point since Thu 17 Dec". */
    fun factorSpoken(label: String, score: String, pressure: String?, change: String?, means: String? = null): String =
        listOfNotNull(if (means == null) label else "$label. $means $score $OF_100", "$score $OF_100".takeIf { means == null }, pressure, change)
            .joinToString(", ")

    // ---- Inputs (registry ids from the server's macro model)

    fun inputLabel(registryId: String): String = when (registryId.trim().uppercase()) {
        "TREASURY_DAILY_10Y" -> "Treasury 10-year yield"
        "TREASURY_DAILY_2Y" -> "Treasury 2-year yield"
        "BLS_CPI_U_ALL_ITEMS" -> "Consumer prices, CPI-U"
        "BLS_UNEMPLOYMENT_RATE" -> "Unemployment rate"
        "UNEMPLOYMENT_RISE" -> "Unemployment, rise from its low"
        "MARKET_STRESS" -> "Stress in financial markets"
        "DOLLAR_OVER_A_YEAR" -> "US dollar over a year"
        "BEA_REAL_GDP" -> "Real GDP growth"
        "EIA_WTI_SPOT" -> "WTI crude oil, spot"
        else -> InboxCopy.humanize(registryId)
    }

    // ---- The five parts of the score

    /** The part of the score a number belongs to; a number of the first score (growth, oil) is a part of its own. */
    fun partOf(registryId: String): String {
        val id = registryId.trim().uppercase()
        return when {
            id.startsWith("TREASURY") -> "RATES"
            id.startsWith("BLS_CPI") -> "PRICES"
            id.contains("UNEMPLOYMENT") -> "JOBS"
            id == "MARKET_STRESS" -> "STRESS"
            id.startsWith("DOLLAR") -> "DOLLAR"
            else -> id
        }
    }

    fun partLabel(part: String): String = when (part) {
        "RATES" -> "Interest rates"
        "PRICES" -> "Prices"
        "JOBS" -> "Jobs"
        "STRESS" -> "Nervous markets"
        "DOLLAR" -> "Strong dollar"
        else -> inputLabel(part)
    }

    /** What a part is and why it presses, in one plain line; null for one without an explanation. */
    fun partMeans(part: String): String? = when (part) {
        "RATES" -> "What the US government pays to borrow. Loans for everybody follow it."
        "PRICES" -> "How much prices for US households rose in a year."
        "JOBS" -> "US workers without a job, and how that changed from the lowest month of the year before."
        "STRESS" -> "How nervous the markets for shares, loans and currencies are. 0 is normal."
        "DOLLAR" -> "The dollar against other currencies. A rise makes US goods dearer abroad."
        else -> null
    }

    /** A number inside its part: "10-year 5.04%"; the only number of a part needs no name. */
    fun numberIn(registryId: String, reading: String, alone: Boolean): String = when (registryId.trim().uppercase()) {
        "TREASURY_DAILY_10Y" -> "10-year $reading"
        "TREASURY_DAILY_2Y" -> "2-year $reading"
        "BLS_UNEMPLOYMENT_RATE" -> "$reading without a job"
        "UNEMPLOYMENT_RISE" -> "$reading points against its low"
        else -> if (alone || registryId.trim().uppercase().startsWith("BLS_")) reading else "${inputLabel(registryId)} $reading"
    }
    fun inAYear(change: String): String = "$change in a year"
    fun stressIndex(value: String): String = "index $value"

    /** Where the numbers of a part stand: the points of a number are the share of weeks in which it was lower. */
    fun standing(points: List<Pair<String, Double>>): String? {
        val known = points.filter { isRanked(it.first) }
        return when {
            known.isEmpty() || known.size != points.size -> null
            known.size == 1 -> "It was lower in ${Fmt.score(known.single().second)} of 100 weeks, 2007 to 2025."
            else -> known.withIndex().joinToString(", ", postfix = ".") { (i, number) ->
                val times = Fmt.score(number.second)
                if (i == 0) "${shortName(number.first)} was lower in $times of 100 weeks, 2007 to 2025" else "${shortName(number.first).lowercase()} in $times"
            }
        }
    }

    private fun isRanked(registryId: String): Boolean = partOf(registryId) != registryId.trim().uppercase() || registryId.uppercase() == "MARKET_STRESS"
    private fun shortName(registryId: String): String = when (registryId.trim().uppercase()) {
        "TREASURY_DAILY_10Y" -> "The 10-year"
        "TREASURY_DAILY_2Y" -> "The 2-year"
        "BLS_UNEMPLOYMENT_RATE" -> "The rate"
        "UNEMPLOYMENT_RISE" -> "The rise"
        else -> inputLabel(registryId)
    }

    /** The score written out; null when [points] do not average to [score] (the person's own mix, or a single part). */
    fun sum(points: List<Double>, score: Double): String? {
        if (points.size < 2 || kotlin.math.abs(points.average() - score) >= 0.5) return null
        return "${points.joinToString(" + ") { Fmt.score(it) }}, divided by ${points.size}, is ${Fmt.score(score)}. " +
            "Every part counts the same."
    }

    // ---- The years before

    const val PAST_KICKER = "Compared with the past"
    fun pastHeadline(higherThan: Int, since: String): String = when {
        higherThan >= 50 -> "Higher than in $higherThan of 100 weeks since $since"
        else -> "Lower than in ${100 - higherThan} of 100 weeks since $since"
    }
    const val PAST_DECK = "The years before are scored the same way, from the same official numbers."
    const val PAST_YEAR_AGO = "A year ago"
    const val PAST_HIGHEST = "Highest"
    const val PAST_LOWEST = "Lowest"

    const val PARTS_TITLE = "What the score is made of"
    const val PARTS_MORE = "Every number, what it means and where it comes from"

    fun sourceName(registryId: String, provider: String?): String? {
        val id = registryId.trim().uppercase()
        return when {
            id.startsWith("TREASURY") -> "U.S. Treasury"
            id.startsWith("BLS") || id.startsWith("UNEMPLOYMENT") -> "BLS"
            id == "MARKET_STRESS" -> "Office of Financial Research"
            id.startsWith("DOLLAR") -> "Federal Reserve"
            id.startsWith("BEA") -> "BEA"
            id.startsWith("EIA") -> "EIA"
            provider.isNullOrBlank() -> null
            provider.trim().lowercase() == "fred" -> "FRED"
            provider.trim().lowercase() == "official_macro" -> null
            else -> InboxCopy.humanize(provider)
        }
    }

    // ---- How is this worked out

    const val HOW_TITLE = "How is this worked out?"
    const val HOW_CAPTION = "The levels, and what goes into the score"
    const val EXPANDED = "Expanded"
    const val COLLAPSED = "Collapsed"
    const val HOW_BODY = "The score runs from 0 to 100, and higher means more pressure. Up to 35 is " +
        "${Words.PRESSURE_LOW}, 36 to 69 is ${Words.PRESSURE_NORMAL} and 70 or more is ${Words.PRESSURE_HIGH}.\n\n" +
        "The score has five parts: interest rates, prices, jobs, nervous markets and the dollar. Each official number is " +
        "held against every week from 2007 to 2025. If it was lower in 80 of 100 weeks, it gets 80 points. Those years " +
        "hold two recessions, very low interest rates and high ones. The score is the average of the five parts. If you " +
        "set your own mix, some numbers count more than others.\n\n" +
        "It says how things are now. It does not predict what comes next."

    // ---- Source sheet

    const val SHEET_METRIC = TITLE
    const val SHEET_DEFINITION = "How much pressure interest rates, prices, jobs, nervous markets and a strong dollar put on the US economy, from 0 to 100. " +
        "Higher means more pressure."
    const val SHEET_FORM = "Official numbers"
    const val SHEET_DERIVATION = "Each official number gets points for how high it is against every week from 2007 to 2025. " +
        "The score is the average of its five parts."
    fun sheetPeriod(asOf: String): String = "as of $asOf"

    // ---- States

    const val EMPTY = "No market pressure score yet."
    const val EMPTY_HOW = "The score appears once Thesis has at least three of its five parts."
    const val LOAD_SUBJECT = "market pressure"
    const val REFRESH_FAILED = "Couldn’t refresh market pressure. This is the last score."
}
