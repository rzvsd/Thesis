package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.today.TapeLine
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Copy of the pages behind Today: the morning markets (called Pulse in the code) and "Your week" (docs/app-redesign/DESIGN-DIRECTION.md
 * 5.6 to 5.8, WP-A). Sentence case, typographic apostrophes (U+2019), numbers through [Fmt]. Section headlines are
 * sentences about the result, built here from data (the kicker is the category; never the kicker repeated).
 */
object TodayCopy {

    // ---- Home: header -------------------------------------------------------------------------------------------

    const val PHASE_PRE_MARKET = "Pre-market"

    /**
     * "Mon 24 Nov · Pre-market" (the phase word is left out when unsure). The Eyebrow sets it in capitals. Each part
     * is kept whole (no-break spaces, a non-breaking hyphen U+2011, which Roboto draws like "-"): a narrow screen
     * wraps only at the " · ", so "PRE-MARKET" never splits across lines. (A word joiner would take the eyebrow's
     * letter spacing and open a gap after the hyphen.)
     */
    fun eyebrow(date: String, phase: String?): String = listOfNotNull(date, phase).joinToString(" · ") { unbreakable(it) }

    private const val NO_BREAK_SPACE = '\u00A0'
    private const val NO_BREAK_HYPHEN = '\u2011'

    private fun unbreakable(part: String): String = part.replace(' ', NO_BREAK_SPACE).replace('-', NO_BREAK_HYPHEN)

    // ---- Day words ("since" captions) ---------------------------------------------------------------------------

    const val DAY_TODAY = "today"
    const val DAY_YESTERDAY = "yesterday"

    /** "Tue": a day within the past week. */
    fun weekday(day: LocalDate): String = day.format(Weekday)

    private val Weekday = DateTimeFormatter.ofPattern("EEE", Locale.US)

    /** The Pulse hero's banner: its meta line right above already gives the time, so the banner does not repeat it. */
    const val OFFLINE_SHOWING_ISSUE = "Offline · showing the copy on this phone"
    const val STALE_SHOWING_ISSUE = "Couldn’t refresh · showing the copy on this phone"

    /**
     * The mark on Today's header when the headline, tape and Pulse are an earlier day's (phone test T-02): "From Mon
     * 23 Nov". Its day is the issue's, so it never claims a newer date than the data.
     */
    fun fromDay(day: String): String = "From $day"

    // ---- Home: tape ---------------------------------------------------------------------------------------------

    /** "Before the open · as of 06:15", "Markets · as of 06:15", "Markets · from Fri 24 Apr" (a dated snapshot, never live). */
    fun tapeCaption(phase: String?, time: String?, day: String?): String {
        val head = if (phase == PHASE_PRE_MARKET) "Before the open" else "Markets"
        return when {
            time != null && day == null -> "$head · as of $time"
            time != null -> "Markets · as of $time, $day"
            day != null -> "Markets · from $day"
            else -> head
        }
    }

    // ---- Home: your names ---------------------------------------------------------------------------------------

    /**
     * The names headline, a conclusion from data: changes since the last visit first, then names that need a
     * review (Watch or At risk), then the all-clear. [monitored] = names with a monitor reading.
     */
    fun namesHeadline(total: Int, monitored: Int, changed: Int, review: Int, intact: Int): String = when {
        total == 0 -> "You don’t follow any companies yet"
        // [changed] counts changes of the thesis only, while the rows below also show score moves.
        changed > 0 && total == 1 -> "The thesis of your one company changed since your last visit"
        changed > 0 -> "The thesis of ${of(changed, total).replaceFirstChar { it.lowercase() }} changed since your last visit"
        review > 0 && total == 1 -> "Your one company needs another look"
        review > 0 -> "${of(review, total)} ${if (review == 1) "needs" else "need"} another look"
        monitored == 0 -> "Thesis has not checked your companies yet"
        intact == total && total == 1 -> "The numbers still support your one thesis"
        intact == total && total == 2 -> "The numbers still support both your theses"
        intact == total -> "The numbers still support all ${num(total)} of your theses"
        else -> "The numbers still support ${num(intact)} of your ${num(total)} theses"
    }

    private fun of(n: Int, total: Int): String =
        if (n == total) "All ${num(total)} of your companies" else "${num(n)} of your companies"

    /** Counts in running copy go through [Fmt] too (grouping, U+2212), as every other number on the screen. */
    private fun num(n: Int): String = Fmt.number(n.toLong())

    /** Line 2 of a company whose thesis changed: "Holds up → Watch, Tue". */
    fun stateChange(from: String, to: String, day: String): String = "$from → $to, $day"

    /** Thesis score change under the score: "+4 since Tue". */
    fun scoreSince(delta: Double, day: String): String = "${scoreChange(delta)} since $day"

    /** The signed change alone ("+4", "−1"): the compact caption when the reason line needs the room. */
    fun scoreChange(delta: Double): String {
        // Fmt.number carries the U+2212 minus; a rise takes its "+" here (Fmt.pts would add the unit).
        val n = delta.roundToLong()
        return (if (n > 0) "+" else "") + Fmt.number(n)
    }

    /** The Deep Dive's age when there is no earlier reading: "Deep Dive · 23 days ago". */
    fun reportAge(relative: String): String = "${Words.DEEP_DIVE} · $relative"

    /** The compact report age, when the full one would crowd out a name's reason line: "Deep Dive · 23d". */
    fun reportAgeShort(days: Long): String = if (days <= 0L) "${Words.DEEP_DIVE} · today" else "${Words.DEEP_DIVE} · ${Fmt.number(days)}d"

    const val NO_REPORT_YET = "No Deep Dive yet"
    const val NO_READING_YET = "Not checked yet"

    /** Monitor state words (sentence case; never the raw enum). */
    fun stateWord(raw: String?): String = Words.thesisState(raw) ?: Words.NOT_YET

    // ---- Home: macro stress -------------------------------------------------------------------------------------

    /** "Market pressure is normal and rising" ([trend]: "rising", "easing", "steady"; null when no reference). */
    fun macroTitle(label: String, trend: String?): String =
        "${Words.MARKET_PRESSURE} is ${label.lowercase()}" + if (trend == null) "" else " and $trend"

    const val TREND_RISING = "rising"
    const val TREND_EASING = "easing"
    const val TREND_STEADY = "steady"

    const val VS_7_DAYS = "vs 7 days ago"

    /** "since Mon 17 Nov" when the reference is not exactly a week old. */
    fun since(day: String): String = "since $day"

    /** The card's one action, spoken by TalkBack. */
    const val OPEN_MACRO = "Open ${Words.MARKET_PRESSURE}"

    /** Sparkline summary subject. */
    const val MACRO_SPARK_SUBJECT = Words.MARKET_PRESSURE

    // ---- Home: today's Pulse ------------------------------------------------------------------------------------

    const val PARTIAL_COVERAGE = "Some data missing"

    /**
     * Fallback headline when the issue has no conclusion of its own: "5 things to know from the markets".
     */
    fun briefChapters(n: Int): String = "${Fmt.count(n, "thing", "things")} to know from the markets"

    // ---- Pulse brief --------------------------------------------------------------------------------------------

    const val PULSE_TITLE = TodayPageCopy.MARKETS
    const val EXPORT_PDF = "Save as PDF"
    const val EXPORTING_PDF = "Making the PDF"
    const val COPY_AS_TEXT = "Copy as text"
    const val COPY_AS_TABLE = "Copy as table"

    /** "Morning markets · Mon 24 Nov" (the hero eyebrow, with the 28 dp gold rule). */
    fun heroEyebrow(date: String?): String = if (date == null) PULSE_TITLE else "$PULSE_TITLE · $date"

    /** "Written 06:30 · numbers from 06:15" (either part may be missing). */
    fun generatedLine(generated: String?, dataAsOf: String?): String? = listOfNotNull(
        generated?.let { "Written $it" },
        dataAsOf?.let { "numbers from $it" },
    ).joinToString(" · ").ifBlank { null }

    const val CHAPTER_MARKETS = "Markets"
    const val CHAPTER_CHANGED = Words.WHAT_CHANGED
    const val CHAPTER_NAMES = TodayPageCopy.COMPANIES
    const val CHAPTER_WATCH = "Coming up"
    const val CHAPTER_HEADLINES = "Headlines"
    const val CHAPTER_SOURCES = "Sources"

    /** Chapter headlines used only when the issue gives no sentence of its own. */
    fun marketsFallback(n: Int): String = "Where ${Fmt.count(n, "market", "markets")} stood"
    /**
     * The Markets headline when the issue's only markets sentence is already the morning line: the levels of the
     * broad index and the 10-year from the tape ("S&P 500 5,525.21 (+0.7%), 10-year Treasury yield 4.29% (−0.03 points).").
     * Null without tape lines.
     */
    fun marketsLevels(lines: List<TapeLine>): String? =
        lines.takeIf { it.isNotEmpty() }?.joinToString(", ", postfix = ".") { "${it.name} ${it.level} (${it.change})" }

    const val CHANGED_FALLBACK = "What the numbers show since last time"

    /**
     * What changed when the issue has events but no prose: a count of what they are ("2 company reports and 1
     * economic figure"); null without events.
     */
    fun eventsHeadline(filings: Int, releases: Int, total: Int): String? {
        if (total <= 0) return null
        val other = total - filings - releases
        if (filings < 0 || releases < 0 || other < 0) return Fmt.count(total, "event", "events")
        val parts = listOfNotNull(
            Fmt.count(filings, "company report", "company reports").takeIf { filings > 0 },
            Fmt.count(releases, "economic figure", "economic figures").takeIf { releases > 0 },
            Fmt.count(other, "other event", "other events").takeIf { other > 0 && (filings > 0 || releases > 0) },
            Fmt.count(other, "event", "events").takeIf { other > 0 && filings == 0 && releases == 0 },
        )
        return if (parts.size <= 1) parts.joinToString("") else parts.dropLast(1).joinToString(", ") + " and " + parts.last()
    }

    /** Reader words for the pipeline's macro series labels; null when a label has none (it is then not shown). */
    fun seriesWords(label: String): String? = when (label.trim().lowercase().replace(Regex("\\s+"), " ")) {
        "cpi-u all items", "cpi", "cpi-u", "consumer price index" -> "consumer prices"
        "core cpi", "cpi-u core" -> "core consumer prices"
        "core pce", "pce" -> "PCE inflation"
        "treasury 10y", "10y treasury", "dgs10" -> "the 10-year Treasury yield"
        "treasury 2y", "2y treasury", "dgs2" -> "the 2-year Treasury yield"
        "treasury 30y", "dgs30" -> "the 30-year Treasury yield"
        "unemployment rate", "unemployment" -> "unemployment"
        "real gdp", "gdp" -> "real GDP"
        "wti spot", "wti", "wti crude" -> "oil"
        "brent", "brent spot" -> "Brent crude"
        "us high yield oas", "high yield oas" -> "the extra interest risky companies pay"
        "vix" -> "how much shares swing"
        else -> null
    }

    /**
     * "Market pressure is high, led by consumer prices and the 10-year Treasury yield." ([series] in the issue's
     * order, which is by pressure); "Market pressure is high." without series.
     */
    fun macroPressure(reading: String, series: List<String>): String = when (series.size) {
        0 -> "$reading."
        1 -> "$reading, led by ${series[0]}."
        else -> "$reading, led by ${series.dropLast(1).joinToString(", ")} and ${series.last()}."
    }

    /** Lists at most this many tickers in [namesRow]; the rest are counted. */
    private const val NAMES_ROW_MAX = 3

    /**
     * The companies in the morning markets, by ticker: "AAPL has news", "AAPL and MSFT have news", "AAPL, MSFT, NVDA
     * and 2 more have news".
     */
    fun namesRow(tickers: List<String>): String {
        val shown = tickers.take(NAMES_ROW_MAX)
        val more = tickers.size - shown.size
        val parts = if (more > 0) shown + "${Fmt.number(more.toLong())} more" else shown
        val joined = if (parts.size == 1) parts.first() else parts.dropLast(1).joinToString(", ") + " and " + parts.last()
        return if (tickers.size == 1) "$joined has news" else "$joined have news"
    }

    fun namesInBrief(n: Int): String =
        if (n == 1) "1 of your companies has news" else "${Fmt.number(n.toLong())} of your companies have news"

    /**
     * The Watch headline when the issue has no sentence of its own: a count of what is on the calendar ("3 events
     * coming up"); every event stays in the list below it.
     */
    fun watchHeadline(n: Int): String = "${Fmt.count(n, "event", "events")} coming up"

    /** Home's Watch row: the first event and how many follow ("Durable goods orders, Wed 08:30; 2 more."). */
    fun watchRow(first: String, more: Int): String =
        if (more <= 0) first else "${first.trimEnd('.', ' ')}; ${Fmt.number(more.toLong())} more."

    /**
     * The Sources headline: a plain count of what the issue links to. It makes no claim that every figure is
     * traced (the app does not link figures to sources).
     */
    fun sourcesHeadline(n: Int): String = "${Fmt.count(n, "source", "sources")} behind this page"

    /** The caption-level label above the coverage notes (once, never a prefix on each note). */
    const val COVERAGE = "About the data"

    /** A section the issue marks incomplete, when the issue has no flags of its own: "Market tape: some data is missing". */
    fun sectionStatus(title: String, unavailable: Boolean): String {
        val name = title.lowercase().replaceFirstChar { it.uppercase() }
        return if (unavailable) "$name: not available yet" else "$name: some data is missing"
    }

    /** "Read at investor.apple.com": the link under a chapter headline that quotes a headline. */
    fun readAt(source: String): String = "Read at $source"

    const val SIGNAL = "What matters"
    const val NOISE = "What matters less"
    const val UPSHOT = "In short"

    const val NO_PULSE_DAY = "No market news for this day"
    const val NO_PULSE_DAY_HOW = "Thesis writes it on days the US market is open, before it opens."
    const val PULSE_ISSUE_SUBJECT = "the morning markets"

    const val COLOPHON = PULSE_TITLE
    /** Says once that this page is the "Pulse" of the alerts and the settings. */
    const val DISCLAIMER = "This page is also called Pulse. It sums up public market data, economic figures and company reports. " +
        "It is not investment advice."

    /** Spoken for a source row: where the link goes. */
    fun sourceCaption(host: String?, date: String?): String? = listOfNotNull(host, date).joinToString(" · ").ifBlank { null }

    // ---- Your week ------------------------------------------------------------------------------------------

    const val DIGEST_TITLE = Words.YOUR_WEEK
    const val THIS_WEEK = "What happened this week"

    /**
     * The lede of the week, built from facts: "Market pressure rose 6 points; 2 of your companies have a new Deep
     * Dive; 1 thesis changed; 5 alerts." Parts with no data are left out; [stateChanges] null means the history is not
     * available. The count is of Deep Dives written this week (the monitor snapshot's report time), not of what the
     * companies published.
     */
    fun digestLede(macroDelta: Double?, filings: Int, stateChanges: Int?, alerts: Int, total: Int): String {
        val parts = mutableListOf<String>()
        if (macroDelta != null) {
            val n = abs(macroDelta).roundToInt()
            parts += when {
                n == 0 -> "${Words.MARKET_PRESSURE} stayed the same"
                macroDelta > 0 -> "${Words.MARKET_PRESSURE} rose ${Fmt.count(n, "point", "points")}"
                else -> "${Words.MARKET_PRESSURE} fell ${Fmt.count(n, "point", "points")}"
            }
        }
        if (total > 0) {
            parts += when (filings) {
                0 -> "no new Deep Dives on your companies"
                1 -> "1 of your companies has a new Deep Dive"
                else -> "${num(filings)} of your companies have a new Deep Dive"
            }
        }
        if (stateChanges != null && total > 0) {
            parts += when (stateChanges) {
                0 -> "no thesis changed"
                1 -> "1 thesis changed"
                else -> "${num(stateChanges)} theses changed"
            }
        }
        parts += Fmt.count(alerts, "alert", "alerts")
        return parts.joinToString("; ").replaceFirstChar { it.uppercase() } + "."
    }

    const val KPI_MACRO = "${Words.MARKET_PRESSURE} now"
    const val KPI_FILINGS = "New Deep Dives"
    const val KPI_STATE_CHANGES = "Theses that changed"
    const val KPI_ALERTS = "Alerts"
    fun amongNames(total: Int): String = "among your ${Fmt.count(total, "company", "companies")}"
    const val LAST_7_DAYS = "last 7 days"

    const val FILINGS_KICKER = "New Deep Dives"
    fun filingsHeadline(n: Int): String = when (n) {
        0 -> "No new Deep Dives on your companies this week"
        1 -> "1 of your companies has a new Deep Dive"
        else -> "${num(n)} of your companies have a new Deep Dive"
    }

    const val MACRO_KICKER = Words.MARKET_PRESSURE
    const val STATE_KICKER = "Your theses"
    /** [sinceDay] ("Tue 1 Dec") when this phone's readings start inside the week. */
    fun stateChangesHeadline(n: Int?, sinceDay: String? = null): String {
        val span = sinceDay?.let { since(it) } ?: "this week"
        return when (n) {
            null -> "There is nothing earlier to compare your theses with yet"
            0 -> "No thesis changed $span"
            1 -> "1 thesis changed $span"
            else -> "${num(n)} theses changed $span"
        }
    }

    /** The number of theses that changed, before this phone has an earlier reading to compare with. */
    const val NO_EARLIER_READING = "nothing earlier to compare with"

    const val ALERTS_KICKER = "${Words.ALERTS} by kind"
    fun alertsHeadline(n: Int, top: String?): String = when {
        n == 0 -> "No alerts this week"
        top == null -> "${Fmt.count(n, "alert", "alerts")} this week"
        else -> "${Fmt.count(n, "alert", "alerts")} this week, most in $top"
    }

    /** Alert category names (never the raw key): the Inbox's own chip labels, so a digest row names its chip. */
    fun categoryName(raw: String?): String = when (val key = raw?.trim()?.lowercase()?.replace(' ', '_')?.replace('-', '_')) {
        "drift" -> InboxCopy.category("thesis_drift")
        null, "" -> "Other"
        else -> InboxCopy.category(key)
    }

    const val LATEST_PULSE_KICKER = TodayPageCopy.MARKETS
    const val OPEN_PULSE = "Open ${TodayPageCopy.MARKETS}"
    const val DIGEST_NO_DATA = "Nothing to sum up yet"
    const val DIGEST_NO_DATA_HOW = "Your week shows what happened to your companies, your alerts and the markets, once there is something to show."

    /** The macro card with a single reading (no line to draw yet). */
    fun macroOneReading(score: String): String = "One score so far: $score. The line starts after the next market day."

    /** What the score is, which way it goes and the window of the line. */
    const val MACRO_WEEK_SCALE = "A score from 0 to 100, last 7 days. Higher means more pressure on the markets."
}
