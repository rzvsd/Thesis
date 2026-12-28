package com.thesis.mobile.ui.today

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.ui.copy.TodayCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.screens.InboxModels
import com.thesis.mobile.ui.screens.MacroReading
import com.thesis.mobile.ui.screens.MacroStressModels
import com.thesis.mobile.ui.screens.isReading
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.macroStressDeltaTone
import com.thesis.mobile.ui.theme.macroStressLabel
import com.thesis.mobile.ui.theme.macroStressTone
import com.thesis.mobile.ui.theme.thesisStateTone
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/*
 * Models of the Today screens (docs/app-redesign/DESIGN-DIRECTION.md 5.6 blocks 4 and 5, 5.8): the names rows and
 * their headline, the macro stress summary with its 7-day comparison, and the weekly digest. Pure functions of the
 * data the app already holds and a clock, so the screens stay thin and the rules are unit-tested.
 */

/** Day words for "since" captions: "today", "yesterday", "Tue" within the week, else "17 Nov". */
internal fun dayWord(at: Instant, clock: Clock, fmt: Fmt): String {
    val zone = clock.zone
    val day = at.atZone(zone).toLocalDate()
    val today = LocalDate.now(clock)
    val days = ChronoUnit.DAYS.between(day, today)
    return when {
        days <= 0L -> TodayCopy.DAY_TODAY
        days == 1L -> TodayCopy.DAY_YESTERDAY
        days < 7L -> TodayCopy.weekday(day)
        else -> fmt.shortDate(day)
    }
}

// ---- Your names ---------------------------------------------------------------------------------------------------

/**
 * One row of Home's names group. [line2] is the whole reason; [line2Forms] are its shorter forms (the sentence cut
 * at a clause, longest first, [line2] first) and [figureCaptionShort] the compact caption ("−1", "Report · 23d").
 * Home measures them against the row's real width and font scale and shows the longest reason that fits whole,
 * giving up the caption's long form before the reason's meaning.
 */
@Immutable
data class NameRowModel(
    val ticker: String,
    val tone: Tone,
    val stateLabel: String?,
    val line2: String,
    val figure: String?,
    val figureCaption: String?,
    val figureCaptionTone: Tone,
    val hasNote: Boolean,
    val changed: Boolean,
    val line2Forms: List<String> = listOf(line2),
    val figureCaptionShort: String? = figureCaption,
    /** The caption is the report's age (metadata Home may leave out for room), not a score change. */
    val figureCaptionIsAge: Boolean = false,
)

@Immutable
data class NamesSummary(
    val headline: String,
    val rows: List<NameRowModel>,
    /** Names not shown ("+N more"). */
    val more: Int,
    val total: Int,
)

object HomeNames {

    const val LIMIT = 5

    /** Severity first (the Names default order): At risk, Watch, no reading, Intact. */
    private fun severity(tone: Tone): Int = when (tone) {
        Tone.Unfavourable -> 0
        Tone.Attention -> 1
        Tone.Unknown, Tone.Neutral -> 2
        Tone.Favourable -> 3
    }

    fun summary(
        watchlist: List<String>,
        snapshots: List<ThesisMonitorSnapshotView>,
        deltas: Map<String, SnapshotDelta>,
        notedTickers: Set<String>,
        clock: Clock,
        fmt: Fmt,
        limit: Int = LIMIT,
    ): NamesSummary {
        val tickers = watchlist.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()
        val byTicker = snapshots.associateBy { it.ticker.trim().uppercase() }
        val noted = notedTickers.map { it.uppercase() }.toSet()
        val all = tickers.mapIndexed { index, ticker ->
            index to row(ticker, byTicker[ticker], deltas[ticker] ?: deltas[ticker.lowercase()], ticker in noted, clock, fmt)
        }
        val ordered = all.sortedWith(
            compareBy<Pair<Int, NameRowModel>>({ severity(it.second.tone) }, { if (it.second.changed) 0 else 1 }, { it.first }),
        ).map { it.second }
        val monitored = tickers.count { byTicker[it] != null }
        val changed = ordered.count { it.changed }
        val review = ordered.count { it.tone == Tone.Attention || it.tone == Tone.Unfavourable }
        val intact = ordered.count { it.tone == Tone.Favourable }
        return NamesSummary(
            headline = TodayCopy.namesHeadline(tickers.size, monitored, changed, review, intact),
            rows = ordered.take(limit),
            more = (ordered.size - limit).coerceAtLeast(0),
            total = tickers.size,
        )
    }

    private fun row(
        ticker: String,
        snapshot: ThesisMonitorSnapshotView?,
        delta: SnapshotDelta?,
        hasNote: Boolean,
        clock: Clock,
        fmt: Fmt,
    ): NameRowModel {
        val state = snapshot?.state ?: delta?.current?.state
        val tone = thesisStateTone(state)
        val previous = delta?.previous
        // A change is told only between two states that have a word.
        val before = previous?.takeIf { delta.stateChanged }?.let { TodayCopy.stateWord(it.state) }
        val after = delta?.let { TodayCopy.stateWord(it.current.state) }
        val changed = before != null && after != null
        val line2 = when {
            before != null && after != null && delta != null ->
                TodayCopy.stateChange(
                    before,
                    after,
                    dayWord(Instant.ofEpochMilli(delta.current.takenAtMs), clock, fmt),
                )
            snapshot != null && snapshot.reason.isNotBlank() -> reasonForms(snapshot.reason).first()
            snapshot != null -> TodayCopy.stateWord(snapshot.state).orEmpty()
            else -> TodayCopy.NO_READING_YET
        }
        // A reason can be shortened at a clause; a state change or a state word cannot.
        val isReason = !changed && snapshot != null && snapshot.reason.isNotBlank()
        val line2Forms = if (isReason && snapshot != null) reasonForms(snapshot.reason) else listOf(line2)
        val score = snapshot?.score ?: delta?.current?.score
        val scoreChange = delta?.scoreChange
        val reportAt = parseInstant(snapshot?.reportGeneratedAt)
        val (caption, captionTone) = when {
            scoreChange != null && previous != null ->
                TodayCopy.scoreSince(scoreChange, dayWord(Instant.ofEpochMilli(previous.takenAtMs), clock, fmt)) to
                    scoreTone(scoreChange)
            reportAt != null -> TodayCopy.reportAge(fmt.relative(reportAt)) to Tone.Neutral
            snapshot != null -> TodayCopy.NO_REPORT_YET to Tone.Unknown
            else -> null to Tone.Neutral
        }
        // The compact caption: the signed change alone (the section is about your last visit), the report age in days.
        val captionShort = when {
            scoreChange != null && previous != null -> TodayCopy.scoreChange(scoreChange)
            reportAt != null -> TodayCopy.reportAgeShort(
                ChronoUnit.DAYS.between(reportAt.atZone(clock.zone).toLocalDate(), LocalDate.now(clock)).coerceAtLeast(0L),
            )
            else -> caption
        }
        return NameRowModel(
            ticker = ticker,
            tone = tone,
            stateLabel = TodayCopy.stateWord(state),
            line2 = line2,
            figure = score?.let { Fmt.score(it) },
            figureCaption = caption,
            figureCaptionTone = captionTone,
            hasNote = hasNote,
            changed = changed,
            line2Forms = line2Forms,
            figureCaptionShort = captionShort,
            figureCaptionIsAge = !(scoreChange != null && previous != null) && reportAt != null,
        )
    }

    /**
     * A monitor reason as row text: its first sentence, then that sentence cut at each clause or before a trailing
     * phrase ([PulseText.rowForms]), longest first, each at
     * most [REASON_MAX_LENGTH] characters; a sentence with no clause that short is cut at a word with an ellipsis.
     */
    private fun reasonForms(raw: String): List<String> {
        val first = PulseText.sentences(PulseText.clean(raw)).firstOrNull() ?: PulseText.clean(raw)
        return PulseText.rowForms(first, minLength = REASON_MIN_LENGTH).filter { it.length <= REASON_MAX_LENGTH }
            .ifEmpty { listOf(PulseText.oneSentence(first, REASON_MAX_LENGTH)) }
    }

    private const val REASON_MAX_LENGTH = 90

    /** Shortest clause a reason is cut to ("Customer concentration rose." keeps its meaning; "Customer." does not). */
    private const val REASON_MIN_LENGTH = 16

    /** A stronger monitor score is favourable; a change that rounds to 0 is neutral. */
    private fun scoreTone(delta: Double): Tone = when {
        Math.round(delta) == 0L -> Tone.Neutral
        delta > 0 -> Tone.Favourable
        else -> Tone.Unfavourable
    }
}

// ---- Macro stress -------------------------------------------------------------------------------------------------

@Immutable
data class MacroSummary(
    val score: Double,
    val label: String,
    val tone: Tone,
    val title: String,
    /** "+6 points" (null when there is no earlier reading). */
    val deltaValue: String?,
    /** "vs 7 days ago" or "since Mon 17 Nov". */
    val deltaReference: String?,
    val deltaTone: Tone,
    val delta: Double?,
    /** Readings over the window, oldest first (the sparkline). */
    val spark: List<Double?>,
    val sparkDays: Int,
    val day: LocalDate?,
)

object MacroModel {

    /**
     * Macro stress now against the Macro Stress page's basis ([MacroStressModels.comparison]): a reading 7 to 9 days
     * earlier, else the previous one ("since" its date). With [weekStart] (the digest) the fallback stays inside the
     * week: the earliest reading on or after it, else no change. The sparkline covers the last [windowDays] days.
     */
    fun summary(
        current: SentimentSnapshotView?,
        history: List<SentimentSnapshotView>,
        fmt: Fmt,
        windowDays: Int = 30,
        weekStart: LocalDate? = null,
    ): MacroSummary? {
        if (current == null || current.score.isNaN()) return null
        val day = parseDay(current.marketDate)
        val dated = history
            .mapNotNull { s -> parseDay(s.marketDate)?.let { it to s } }
            .filter { day == null || it.first.isBefore(day) }
            .sortedBy { it.first }
        // [current] stays the latest: a history row of the same date never replaces it.
        val readings = day?.takeIf { current.score.isFinite() }?.let { d ->
            MacroStressModels.readings(null, history).filter { it.date.isBefore(d) } + MacroReading(d, current.score, current)
        }.orEmpty()
        val comparison = MacroStressModels.comparison(readings)
        val reference = when {
            comparison == null -> null
            comparison.second || weekStart == null -> comparison.first
            else -> readings.dropLast(1).firstOrNull { !it.date.isBefore(weekStart) }
        }
        val delta = reference?.let { MacroStressModels.shownChange(it.score, current.score) }
        val refText = reference?.let { r ->
            if (comparison?.second == true && r.date == day?.minusDays(7)) TodayCopy.VS_7_DAYS else TodayCopy.since(fmt.marketDate(r.date))
        }
        val trend = delta?.let {
            when {
                it >= 0.5 -> TodayCopy.TREND_RISING
                it <= -0.5 -> TodayCopy.TREND_EASING
                else -> TodayCopy.TREND_STEADY
            }
        }
        val label = macroStressLabel(current.score)
        val windowStart = day?.minusDays(windowDays.toLong() - 1)
        val spark = (dated.filter { windowStart == null || !it.first.isBefore(windowStart) }.map { it.second.score } + current.score)
        return MacroSummary(
            score = current.score,
            label = label,
            tone = macroStressTone(current.score),
            title = TodayCopy.macroTitle(label, trend),
            deltaValue = delta?.let { Fmt.pts(it) },
            deltaReference = refText,
            deltaTone = delta?.let { macroStressDeltaTone(it) } ?: Tone.Neutral,
            delta = delta,
            spark = spark,
            sparkDays = windowDays,
            day = day,
        )
    }
}

// ---- Weekly digest ------------------------------------------------------------------------------------------------

@Immutable
data class FilingRowModel(val ticker: String, val reportId: String?, val sub: String, val tone: Tone, val stateLabel: String?)

@Immutable
data class StateChangeRowModel(val ticker: String, val line2: String, val tone: Tone, val stateLabel: String?)

@Immutable
data class CategoryCount(val category: String, val label: String, val count: Int)

@Immutable
data class DigestModel(
    val start: LocalDate,
    val end: LocalDate,
    val total: Int,
    val macro: MacroSummary?,
    val filings: List<FilingRowModel>,
    /** Null when the snapshot history is not available. */
    val stateChanges: List<StateChangeRowModel>?,
    /** The day ("Tue 1 Dec") of the earliest reading [stateChanges] compare with, when later than [start]; else null. */
    val stateChangesSince: String?,
    val alerts: List<CategoryCount>,
    val alertsTotal: Int,
    val pulseLine: String?,
    val pulseDate: String?,
) {
    val lede: String
        get() = TodayCopy.digestLede(macro?.delta, filings.size, stateChanges?.size, alertsTotal, total)

    /** The category with the most alerts; null when none, or when two share the most. */
    val topAlertLabel: String?
        get() = alerts.firstOrNull()?.takeIf { it.count > (alerts.getOrNull(1)?.count ?: 0) }?.label

    /** Nothing to sum up: no names, no macro reading, no alerts and no Pulse. */
    val isEmpty: Boolean get() = total == 0 && macro == null && alertsTotal == 0 && pulseLine == null
}

object DigestBuilder {

    fun build(
        digestDate: String?,
        clock: Clock,
        fmt: Fmt,
        watchlist: List<String>,
        monitorSnapshots: List<ThesisMonitorSnapshotView>,
        sentimentCurrent: SentimentSnapshotView?,
        sentimentHistory: List<SentimentSnapshotView>,
        alerts: List<AlertLedgerItemView>,
        weeklyDeltas: List<SnapshotDelta>?,
        reportSummaries: Map<String, ReportSummaryView>,
        pulseLine: String?,
        pulseDate: String?,
    ): DigestModel {
        val end = parseDay(digestDate) ?: LocalDate.now(clock)
        val start = end.minusDays(6)
        val zone = clock.zone
        fun inWeek(at: Instant?): Boolean {
            val d = at?.atZone(zone)?.toLocalDate() ?: return false
            return !d.isBefore(start) && !d.isAfter(end)
        }
        val tickers = watchlist.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.toSet()
        // Strictly the names the reader follows: with an empty watchlist nothing is "among your names".
        val followed = monitorSnapshots.filter { it.ticker.trim().uppercase() in tickers }

        val filings = followed
            .mapNotNull { s -> parseInstant(s.reportGeneratedAt)?.takeIf(::inWeek)?.let { s to it } }
            .sortedByDescending { it.second }
            .map { (s, at) ->
                val change = s.reportId?.let { reportSummaries[it] }?.changeSummary?.topChanges?.firstOrNull()?.title
                    ?.let { PulseText.clean(it) }?.ifBlank { null }
                FilingRowModel(
                    ticker = s.ticker.trim().uppercase(),
                    reportId = s.reportId,
                    sub = change ?: TodayCopy.reportAge(fmt.relative(at)),
                    tone = thesisStateTone(s.state),
                    stateLabel = TodayCopy.stateWord(s.state),
                )
            }

        val stateChanges = weeklyDeltas?.filter { it.stateChanged }?.mapNotNull { d ->
            val prev = d.previous?.takeIf { it.isReading() && d.current.isReading() } ?: return@mapNotNull null
            val before = TodayCopy.stateWord(prev.state) ?: return@mapNotNull null
            val after = TodayCopy.stateWord(d.current.state) ?: return@mapNotNull null
            StateChangeRowModel(
                ticker = d.ticker.trim().uppercase(),
                line2 = TodayCopy.stateChange(
                    before,
                    after,
                    // Dated from the reading compared with: the refresh time is not when the state changed.
                    TodayCopy.since(fmt.marketDate(Instant.ofEpochMilli(prev.takenAtMs).atZone(zone).toLocalDate())),
                ),
                tone = thesisStateTone(d.current.state),
                stateLabel = after,
            )
        }
        // This phone's readings can start inside the week: the count then runs from the earliest one compared with.
        val stateChangesSince = weeklyDeltas?.mapNotNull { it.previous?.takenAtMs }?.minOrNull()
            ?.let { ms -> Instant.ofEpochMilli(ms).atZone(zone).toLocalDate() }
            ?.takeIf { it.isAfter(start) }
            ?.let { fmt.marketDate(it) }

        val weekAlerts = alerts.filter { inWeek(parseInstant(it.createdAt)) }
        val byCategory = weekAlerts
            // The Inbox's own key (spaces and hyphens to `_`, drift to thesis_drift, other to system), so a row's
            // category filters the Inbox it opens.
            .groupBy(InboxModels::categoryKey)
            .map { (k, v) -> CategoryCount(k, TodayCopy.categoryName(k), v.size) }
            .sortedWith(compareByDescending<CategoryCount> { it.count }.thenBy { it.label })

        return DigestModel(
            start = start,
            end = end,
            total = tickers.size,
            macro = MacroModel.summary(sentimentCurrent, sentimentHistory, fmt, windowDays = 7, weekStart = start),
            filings = filings,
            stateChanges = stateChanges,
            stateChangesSince = stateChangesSince,
            alerts = byCategory,
            alertsTotal = weekAlerts.size,
            pulseLine = pulseLine?.ifBlank { null },
            pulseDate = pulseDate,
        )
    }
}
