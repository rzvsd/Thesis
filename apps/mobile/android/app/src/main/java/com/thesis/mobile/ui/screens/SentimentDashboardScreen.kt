package com.thesis.mobile.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import com.thesis.mobile.model.MacroPast
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import com.thesis.mobile.ui.charts.kit.ChartCard
import com.thesis.mobile.ui.charts.kit.ChartHeights
import com.thesis.mobile.ui.charts.kit.ChartMath
import com.thesis.mobile.ui.charts.kit.ChartSeries
import com.thesis.mobile.ui.charts.kit.LineChart
import com.thesis.mobile.ui.charts.kit.LineChartData
import com.thesis.mobile.ui.charts.kit.LineChartReadout
import com.thesis.mobile.ui.charts.kit.ScaleBar
import com.thesis.mobile.ui.charts.kit.macroStressBands
import com.thesis.mobile.ui.charts.kit.macroStressSegments
import com.thesis.mobile.ui.charts.kit.rememberLineChartState
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.CardVariant
import com.thesis.mobile.ui.components.CompareColumn
import com.thesis.mobile.ui.components.CompareRow
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.components.DataRow
import com.thesis.mobile.ui.components.EmptyState
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.Eyebrow
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.Loadable
import com.thesis.mobile.ui.components.Meter
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.SkeletonBlock
import com.thesis.mobile.ui.components.SkeletonChart
import com.thesis.mobile.ui.components.SkeletonText
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.SourceSheet
import com.thesis.mobile.ui.components.StateCrossfade
import com.thesis.mobile.ui.components.StatusBadge
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.ThesisRefreshBox
import com.thesis.mobile.ui.components.ThesisTopBar
import com.thesis.mobile.ui.components.ledeText
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.MacroStressCopy
import com.thesis.mobile.ui.copy.MacroWeightCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.RollingNumber
import com.thesis.mobile.ui.motion.ShimmerHost
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberShowSkeleton
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.macroStressDeltaTone
import com.thesis.mobile.ui.theme.macroStressLabel
import com.thesis.mobile.ui.theme.macroStressTone
import com.thesis.mobile.ui.theme.textColor
import com.thesis.mobile.ui.theme.tnum
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs

/*
 * Market pressure (docs/app-redesign/DESIGN-DIRECTION.md 5.9). File name kept; the composable is MacroStressScreen.
 *
 * 1. Own top bar: back, "Market pressure" (the shell draws no bar on this destination).
 * 2. Header: eyebrow with the reading date, the sentence first ("Market pressure is Normal and rose 6 points this week"),
 *    then the score (final on first paint, RollingNumber on refresh) with an info target opening the SourceSheet,
 *    the regime badge, the change against a week ago (rising stress is Unfavourable), the 0 to 100 ScaleBar and one line on what the score is.
 * 3. Range: SegmentedControl 30D · 90D · 1Y · Max (since February 2007).
 * 4. Trend: the kit LineChart, featured height, y pinned 0 to 100, regime bands, dates on the x axis, scrub
 *    rewriting the card's readout, morph on a range change, draw-on once per reading date; "Show table" opens the
 *    readings (date, score, change). The top bar's copy action puts them on the clipboard as tab-separated text
 *    (until the kit's ChartCard offers "Copy as table" by its table, HANDOFF-F 9b).
 * 5. What drives it: a generated headline, one row per part of the score (its numbers, what they mean against every week
 *    since 2007, meter 0 to 100, change on the same basis as the header), the sum and the source caption.
 *    Then where today stands in the years before: a year ago, the highest and the lowest score.
 * 6. How is this worked out: a collapsible explanation of the scale and the levels.
 *
 * Hero motion: the chart draw-on, then scrub. Refresh: ThesisRefreshBox bound to the ViewModel's isMacroRefreshing.
 */

/** The range segments in days (5.9: default 30). */
internal val MacroStressRanges: List<Int> = listOf(30, 90, 365, 7300)

private const val DEFAULT_RANGE = 30

/** Ranges above this come as one score a week, and above [WEEKLY_RANGE_MAX] as one a month, in their own list. */
internal const val DAILY_RANGE_MAX = 90
private const val WEEKLY_RANGE_MAX = 400
private const val WEEK_DAYS = 7L

/** Days a range's first reading may miss its start (a weekend) and still read as the whole range. */
private const val WINDOW_SLACK_DAYS = 3

/** A reading counts as "a week ago" when it is 7 to 9 days old (weekends and holidays have no reading). */
private const val WEEK_DAYS_MAX = 9L

/** From these points on a part is at high, or normal, pressure: the bands of the score itself (Semantic.kt, the server). */
private const val PRESSURE_HIGH_FROM = 70.0
private const val PRESSURE_MEDIUM_FROM = 36.0

/** Scores closer than this read as unchanged ("held steady"), matching macroStressDeltaTone's Neutral. */
private const val FLAT = 0.5

private const val SCORE_MAX = 100.0

/** One day's macro stress reading. */
@Immutable
internal data class MacroReading(val date: LocalDate, val score: Double, val snapshot: SentimentSnapshotView)

/** One part of the score ("What drives it"): one or two official numbers that count together. */
@Immutable
internal data class MacroFactor(
    val key: String,
    val label: String,
    val score: Double,
    val scoreText: String,
    /** Its numbers and the pressure they mean: "10-year 5.04%, 2-year 4.85% · high pressure". */
    val sub: String?,
    val change: Double?,
    val changeText: String?,
    val changeTone: Tone,
    /** What the part is, and where its numbers stand against the weeks since 2007. */
    val means: String?,
    val spoken: String,
)

/** Everything the screen shows, built from the ViewModel's snapshots (pure; see MacroStressModelTest). */
@Immutable
internal data class MacroStressModel(
    val asOf: LocalDate?,
    val asOfText: String?,
    val score: Double,
    val label: String,
    val tone: Tone,
    val leadClause: String,
    val changeClause: String?,
    /** The change against [deltaReference]'s reading, or null with no earlier reading. */
    val delta: Double?,
    val deltaText: String?,
    val deltaReference: String?,
    val deltaTone: Tone,
    val rangeDays: Int,
    val chart: LineChartData,
    val chartTitle: String,
    /** "…, last 30 days", or "…, since 20 Nov, 4 readings" when the history starts inside the range. */
    val chartSubtitle: String,
    val chartSummary: String,
    /** The window's first reading date ("30 Oct"), the readout change's basis; null with one reading. */
    val windowStartText: String?,
    val table: CompareTableModel?,
    /** "Copy readings as table": the same readings as plain numbers for a spreadsheet ([MacroStressModels.tsv]). */
    val tsv: String?,
    val factors: List<MacroFactor>,
    val factorHeadline: String,
    val factorDeck: String?,
    /** The score as a sum, "98 + 82 + 75 + 33 + 20, divided by 5, is 62."; null when the parts do not count the same. */
    val sum: String?,
    val sources: List<String>,
    /** Today against the years before; null without them, or with the person's own mix. */
    val past: MacroPast?,
    val sheetInputs: List<Pair<String, String>>,
)

internal object MacroStressModels {

    /** The range the screen shows: [days] when it is one of the segments, else 30. */
    fun normalizeRange(days: Int): Int = if (days in MacroStressRanges) days else DEFAULT_RANGE

    /** "2025-11-24" (or a longer ISO date-time) as a date; null when unreadable. */
    fun parseDate(raw: String?): LocalDate? =
        raw?.trim()?.take(ISO_DATE_LENGTH)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    /** Readings oldest first, one per date (the later calculation wins), [current] included. */
    fun readings(current: SentimentSnapshotView?, history: List<SentimentSnapshotView>): List<MacroReading> {
        val byDate = linkedMapOf<LocalDate, MacroReading>()
        (history + listOfNotNull(current))
            .mapNotNull { s -> parseDate(s.marketDate)?.takeIf { s.score.isFinite() }?.let { MacroReading(it, s.score, s) } }
            .sortedWith(compareBy<MacroReading>({ it.date }, { it.snapshot.calculatedAt }))
            .forEach { byDate[it.date] = it }
        return byDate.values.sortedBy { it.date }
    }

    /**
     * The reading to compare the latest with: the newest one 7 to 9 days older ("this week"); failing that the
     * previous reading. The flag says whether it is the week basis.
     */
    fun comparison(readings: List<MacroReading>): Pair<MacroReading, Boolean>? {
        val latest = readings.lastOrNull() ?: return null
        val earlier = readings.dropLast(1)
        val week = earlier.lastOrNull { ChronoUnit.DAYS.between(it.date, latest.date) >= WEEK_DAYS }
            ?.takeIf { ChronoUnit.DAYS.between(it.date, latest.date) <= WEEK_DAYS_MAX }
        return week?.let { it to true } ?: earlier.lastOrNull()?.let { it to false }
    }

    fun build(
        current: SentimentSnapshotView?,
        history: List<SentimentSnapshotView>,
        rangeDays: Int,
        fmt: Fmt,
        /** The scores of a long range, one a week or a month; the daily [history] still says what changed this week. */
        long: List<SentimentSnapshotView> = emptyList(),
    ): MacroStressModel? {
        val all = readings(current, history)
        val latest = all.lastOrNull() ?: return null
        val days = normalizeRange(rangeDays)
        val score = latest.score.coerceIn(0.0, SCORE_MAX)
        val label = macroStressLabel(score)

        // Header: the change against a week ago (or the previous reading), rising stress Unfavourable.
        val comparison = comparison(all)
        val delta = comparison?.let { shownChange(it.first.score, latest.score) }
        val basisDate = comparison?.first?.date?.let { nb(fmt.marketDate(it)) }
        val weekly = comparison?.second == true && comparison.first.date == latest.date.minusDays(WEEK_DAYS)
        val changeClause = when {
            delta == null || basisDate == null -> null
            comparison.second -> MacroStressCopy.changeClause(delta, MacroStressCopy.THIS_WEEK)
            else -> MacroStressCopy.changeClause(delta, MacroStressCopy.since(basisDate))
        }
        val deltaReference = when {
            basisDate == null -> null
            weekly -> MacroStressCopy.VS_WEEK_AGO
            else -> MacroStressCopy.versus(basisDate)
        }

        // Trend: the last [days] calendar days up to the latest reading.
        val far = days > DAILY_RANGE_MAX
        val line = if (far && long.isNotEmpty()) readings(latest.snapshot, long) else all
        val window = line.filter { ChronoUnit.DAYS.between(it.date, latest.date) < days }
        fun dayLabel(date: LocalDate): String = nb(
            when {
                !far -> fmt.shortDate(date)
                days <= WEEKLY_RANGE_MAX -> Fmt.dateWithYear(date)
                else -> date.format(MonthOfYear)
            },
        )
        val chart = LineChartData(
            series = listOf(ChartSeries(MacroStressCopy.SERIES, window.map { it.score }, subject = true)),
            // Non-breaking, so the readout's date never splits into "24" over "Nov" at large font sizes.
            xLabels = window.map { dayLabel(it.date) },
            dates = window.map { it.date },
        )
        val first = window.first().score
        // The readings can start inside the range (a short history, or a gap at the window's start): the text then
        // names the first date and the number of readings, never the range's days it does not have. A few days of
        // slack keep a weekend at the start of an ordinary range in the normal form.
        val short = ChronoUnit.DAYS.between(window.first().date, latest.date) + 1 < days - WINDOW_SLACK_DAYS
        val startDate = dayLabel(window.first().date)
        val pace = if (days <= WEEKLY_RANGE_MAX) MacroStressCopy.ONE_A_WEEK else MacroStressCopy.ONE_A_MONTH
        val chartTitle = when {
            window.size < 2 -> MacroStressCopy.chartTitleOne(latest.score)
            far && long.isNotEmpty() -> MacroStressCopy.chartTitleFrom(shown(first), shown(latest.score), startDate)
            short -> MacroStressCopy.chartTitleSince(shown(first), shown(latest.score), startDate, window.size)
            else -> MacroStressCopy.chartTitle(shown(first), shown(latest.score), days)
        }
        val chartSummary = ChartMath.summary(
            MacroStressCopy.SERIES,
            window.map { it.score },
            { Fmt.score(it) },
            when {
                far && long.isNotEmpty() -> "Since $startDate, $pace"
                short -> MacroStressCopy.rangeSpokenSince(startDate, window.size)
                else -> MacroStressCopy.rangeSpoken(days)
            },
            label,
        )

        // The parts of the score, their change on the same basis as the header's.
        val previous = comparison?.first?.takeIf { it.snapshot.subScores.isNotEmpty() }
            ?: all.dropLast(1).lastOrNull { it.snapshot.subScores.isNotEmpty() }
        val previousDate = previous?.date?.let { nb(fmt.marketDate(it)) }
        val before = previous?.let { parts(it.snapshot) }.orEmpty()
        val inputs = latest.snapshot.subScores
        // Heaviest pressure first; the sort is stable, so ties keep the server's order.
        val factors = parts(latest.snapshot).map { (part, numbers) ->
            factor(part, numbers, before[part]?.let(::points), previousDate, fmt)
        }.sortedByDescending { it.score }
        val scoreDelta = previous?.let { shownChange(it.score, latest.score) }

        return MacroStressModel(
            asOf = latest.date,
            asOfText = nb(fmt.marketDate(latest.date)),
            score = score,
            label = label,
            tone = macroStressTone(score),
            leadClause = MacroStressCopy.leadClause(label),
            changeClause = changeClause,
            delta = delta,
            deltaText = delta?.let { Fmt.pts(it) },
            deltaReference = deltaReference,
            deltaTone = delta?.let(::macroStressDeltaTone) ?: Tone.Neutral,
            rangeDays = days,
            chart = chart,
            chartTitle = chartTitle,
            chartSubtitle = when {
                far && long.isNotEmpty() -> MacroStressCopy.chartSubtitleFrom(startDate, pace)
                short -> MacroStressCopy.chartSubtitleSince(startDate, window.size)
                else -> MacroStressCopy.chartSubtitle(days)
            },
            chartSummary = chartSummary,
            windowStartText = window.takeIf { it.size > 1 }?.first()?.date?.let(::dayLabel),
            table = table(window) { if (far) Fmt.dateWithYear(it) else fmt.marketDate(it) },
            tsv = tsv(window),
            factors = factors,
            factorHeadline = factorHeadline(factors, scoreDelta),
            factorDeck = if (factors.any { it.change != null } && previousDate != null) MacroStressCopy.changeSince(previousDate) else null,
            sum = MacroStressCopy.sum(factors.map { it.score }, score),
            sources = inputs.mapNotNull { MacroStressCopy.sourceName(it.inputName, it.provider) }.distinct(),
            past = latest.snapshot.past,
            sheetInputs = factors.map { it.label to listOfNotNull(it.scoreText, pressureWord(it.score)).joinToString(", ") },
        )
    }

    /** The numbers that have points, by the part of the score they belong to, in the server's order. */
    private fun parts(snapshot: SentimentSnapshotView): Map<String, List<SentimentSubScoreView>> =
        snapshot.subScores.filter { it.available && it.normalizedScore?.isFinite() == true }
            .groupBy { MacroStressCopy.partOf(it.inputName) }

    /** The points of one part: the average of its numbers. */
    private fun points(numbers: List<SentimentSubScoreView>): Double =
        numbers.map { it.normalizedScore!!.coerceIn(0.0, SCORE_MAX) }.average()

    private val MonthOfYear = java.time.format.DateTimeFormatter.ofPattern("MMM yyyy", java.util.Locale.US)

    /** [s] with non-breaking spaces: a date ("24 Nov") that wraps as one word. */
    fun nb(s: String): String = s.replace(' ', '\u00A0')

    /** A score as the screen shows it: whole points, half away from zero (as [Fmt.score] rounds). */
    fun shown(score: Double): Double = BigDecimal.valueOf(score).setScale(0, RoundingMode.HALF_UP).toDouble()

    /**
     * The change between two scores as the screen shows them, so the numbers on screen add up: 32.82 to 38.40
     * reads "33" and "38", so the change reads +5, never the +6 the unrounded difference would show.
     */
    fun shownChange(from: Double, to: Double): Double = shown(to) - shown(from)

    /** "high pressure" / "normal pressure" / "low pressure" for an input's 0 to 100 rating. */
    fun pressureWord(score: Double?): String? = when {
        score == null || !score.isFinite() -> null
        shown(score) >= PRESSURE_HIGH_FROM -> MacroStressCopy.PRESSURE_HIGH
        shown(score) >= PRESSURE_MEDIUM_FROM -> MacroStressCopy.PRESSURE_MEDIUM
        else -> MacroStressCopy.PRESSURE_LOW
    }

    /**
     * The headline over the inputs, a sentence about the result: the input that moved most in the direction of the
     * score's change since the previous reading; with no change, the input that carries the most pressure.
     */
    fun factorHeadline(factors: List<MacroFactor>, scoreDelta: Double?): String {
        if (factors.isEmpty()) return MacroStressCopy.NO_FACTORS
        if (scoreDelta != null && scoreDelta >= FLAT) {
            tiedLabel(factors.filter { (it.change ?: 0.0) > 0.0 }) { it.change!! }
                ?.let { return MacroStressCopy.didMostOfTheRise(it) }
        }
        if (scoreDelta != null && scoreDelta <= -FLAT) {
            tiedLabel(factors.filter { (it.change ?: 0.0) < 0.0 }) { -it.change!! }
                ?.let { return MacroStressCopy.didMostOfTheFall(it) }
        }
        val top = factors.maxOf { it.score }
        val leaders = factors.filter { abs(it.score - top) < FLAT }
        // Every input at the same level: no single input leads. Inputs that tie at the top are named together.
        return when {
            factors.size > 1 && leaders.size == factors.size -> MacroStressCopy.EVEN_PRESSURE
            leaders.size == 1 -> MacroStressCopy.carriesMost(leaders.single().label)
            else -> MacroStressCopy.carryMost(MacroStressCopy.jointly(leaders.map { it.label }))
        }
    }

    /** The label of the input with the largest [by], or the inputs that tie for it named together; null when none. */
    private fun tiedLabel(factors: List<MacroFactor>, by: (MacroFactor) -> Double): String? {
        val top = factors.maxOfOrNull(by) ?: return null
        val tied = factors.filter { abs(by(it) - top) < FLAT }
        return if (tied.size == 1) tied.single().label else MacroStressCopy.jointly(tied.map { it.label })
    }

    private fun factor(part: String, numbers: List<SentimentSubScoreView>, previous: Double?, previousDate: String?, fmt: Fmt): MacroFactor {
        val score = points(numbers)
        val label = MacroStressCopy.partLabel(part)
        val change = previous?.let { shownChange(it, score) }
        // The rows show the change alone (the section deck names the date); TalkBack hears the date too.
        val changeText = change?.let { Fmt.pts(it) }
        val changeSpoken = change?.let { c -> previousDate?.let { "${Fmt.pts(c)} ${MacroStressCopy.since(it)}" } ?: Fmt.pts(c) }
        val pressure = pressureWord(score)
        // Next to another number the month would read as one more number.
        val readings = numbers.mapNotNull { n -> reading(if (numbers.size > 1) n.copy(notes = null) else n, fmt)?.let { MacroStressCopy.numberIn(n.inputName, it, alone = numbers.size == 1) } }
        val means = listOfNotNull(MacroStressCopy.partMeans(part), MacroStressCopy.standing(numbers.map { it.inputName to it.normalizedScore!! }))
            .joinToString("\n").ifEmpty { null }
        return MacroFactor(
            key = part,
            label = label,
            score = score,
            scoreText = Fmt.score(score),
            sub = listOfNotNull(readings.joinToString(", ").ifEmpty { null }, pressure).joinToString(" · ").ifEmpty { null },
            change = change,
            changeText = changeText,
            changeTone = change?.let(::macroStressDeltaTone) ?: Tone.Neutral,
            means = means,
            spoken = MacroStressCopy.factorSpoken(label, Fmt.score(score), pressure, changeSpoken, means?.replace("\n", " ")),
        )
    }

    /** The input's own reading with its period: "4.40%, 21 Nov", "index 315.6, Oct 2025", "$71.20". */
    fun reading(s: SentimentSubScoreView, fmt: Fmt): String? {
        val raw = s.rawValue?.takeIf { it.isFinite() } ?: return null
        val id = s.inputName.trim().uppercase()
        val value = when {
            id.startsWith("TREASURY") -> Fmt.pct(raw, dp = 2)
            // Since 2026-12-22 the change over a year in percent; older days hold the index itself (about 300).
            id.startsWith("BLS_CPI") -> if (raw < CPI_INDEX_MIN) MacroStressCopy.inAYear(Fmt.signedPct(raw, dp = 1)) else "index ${Fmt.number(raw, 1)}"
            id.startsWith("DOLLAR") -> MacroStressCopy.inAYear(Fmt.signedPct(raw, dp = 1))
            id == "UNEMPLOYMENT_RISE" -> Fmt.number(raw, 1).let { if (raw > 0) "+$it" else it }
            id == "MARKET_STRESS" -> MacroStressCopy.stressIndex(Fmt.number(raw, 1))
            id.startsWith("BLS_UNEMPLOYMENT") || id.startsWith("BEA_") -> Fmt.pct(raw, dp = 1)
            id.startsWith("EIA") -> Fmt.money(raw)
            else -> Fmt.number(raw, 2)
        }
        // A monthly number says its month; the others are of the last days.
        val period = period(s.notes, fmt)?.takeIf { id.startsWith("BLS_") || id.startsWith("BEA_") }
        return if (period == null) value else "$value, $period"
    }

    private const val CPI_INDEX_MIN = 50.0
    private val PeriodInReason = Regex("\\(([^()]+)\\)\\.?\\s*$")
    private val YearMonth = Regex("^(\\d{4})-(\\d{2})$")
    private val YearQuarter = Regex("^(\\d{4})-?Q([1-4])$", RegexOption.IGNORE_CASE)

    /** The period at the end of the server's reason ("... (2025-10)."), as words; never a raw ISO date. */
    fun period(notes: String?, fmt: Fmt): String? {
        val raw = notes?.let { PeriodInReason.find(it)?.groupValues?.get(1)?.trim() } ?: return null
        parseDate(raw)?.takeIf { raw.length >= ISO_DATE_LENGTH }?.let { return fmt.shortDate(it) }
        YearMonth.find(raw)?.let { m ->
            val month = m.groupValues[2].toInt()
            if (month in 1..12) {
                return java.time.YearMonth.of(m.groupValues[1].toInt(), month)
                    .format(java.time.format.DateTimeFormatter.ofPattern("MMM yyyy", java.util.Locale.US))
            }
        }
        YearQuarter.find(raw)?.let { m -> return "Q${m.groupValues[2]} ${m.groupValues[1]}" }
        return null
    }

    /** "Show table": the readings in the window, newest first, with the change from the reading before. */
    fun table(window: List<MacroReading>, day: (LocalDate) -> String): CompareTableModel? {
        if (window.isEmpty()) return null
        val rows = window.indices.reversed().map { i ->
            val r = window[i]
            val change = window.getOrNull(i - 1)?.let { shownChange(it.score, r.score) }
            CompareRow(
                label = day(r.date),
                values = listOf(Fmt.score(r.score)),
                delta = change?.let { Fmt.number(it, 0).let { n -> if (it >= FLAT) "+$n" else n } },
                deltaTone = change?.let(::macroStressDeltaTone) ?: Tone.Neutral,
            )
        }
        return CompareTableModel(
            columns = listOf(CompareColumn(MacroStressCopy.TABLE_SCORE, subject = true)),
            rows = rows,
            labelHeader = MacroStressCopy.TABLE_DATE,
            deltaHeader = MacroStressCopy.TABLE_CHANGE,
        )
    }

    /**
     * The readings of [table] for a spreadsheet, newest first: the date as ISO (which Excel and Sheets read as a
     * date), the score and the change from the reading before as plain numbers (ASCII minus, one decimal, the unit
     * in the header), an empty cell for the first reading's change. Compare names and Compare reports copy the same
     * way (principle 13).
     */
    fun tsv(window: List<MacroReading>): String? {
        if (window.isEmpty()) return null
        val lines = mutableListOf(listOf(MacroStressCopy.TABLE_DATE, MacroStressCopy.TSV_SCORE, MacroStressCopy.TSV_CHANGE))
        window.indices.reversed().forEach { i ->
            val r = window[i]
            val change = window.getOrNull(i - 1)?.let { r.score - it.score }
            lines += listOf(r.date.toString(), rawCell(r.score, 1), rawCell(change, 1))
        }
        return lines.joinToString("\n") { it.joinToString("\t") }
    }

    private const val ISO_DATE_LENGTH = 10
}

/**
 * Macro Stress (5.9). [history] is the ViewModel's readings for the selected range (any order); [current] the
 * latest snapshot. [refreshing] is `isMacroRefreshing`; [onRefresh] reloads (by default the selected range again).
 * [padding] is the shell's: its bottom keeps the last block above the navigation bar; the top bar applies the
 * status-bar inset itself.
 */
@Composable
fun MacroStressScreen(
    current: SentimentSnapshotView?,
    history: List<SentimentSnapshotView>,
    selectedRangeDays: Int,
    sentimentError: String?,
    onSelectRange: (Int) -> Unit,
    onBack: () -> Unit,
    /** The scores of a range over 90 days, one a week or a month (any order); [history] stays the last days. */
    longHistory: List<SentimentSnapshotView> = emptyList(),
    padding: PaddingValues = PaddingValues(),
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    /** How much each input counts, by its id; an input missing here counts once (the server's own score). */
    weights: Map<String, Double> = emptyMap(),
    /** Sets one input's weight; null leaves the page without "Customize". */
    onWeight: ((id: String, weight: Double) -> Unit)? = null,
    onResetWeights: () -> Unit = {},
) {
    val fmt = LocalFmt.current
    val range = MacroStressModels.normalizeRange(selectedRangeDays)
    val model = remember(current, history, longHistory, range, fmt, weights) {
        MacroStressModels.build(
            current?.let { MacroWeights.apply(it, weights) },
            history.mapNotNull { MacroWeights.apply(it, weights) },
            range,
            fmt,
            longHistory.mapNotNull { MacroWeights.apply(it, weights) },
        )
    }
    // The newest day as the server scored it: what the weights work on, and "the usual score".
    val official = remember(current, history) { MacroStressModels.readings(current, history).lastOrNull()?.snapshot }
    var weighing by rememberSaveable { mutableStateOf(false) }
    val refresh = onRefresh ?: { onSelectRange(range) }
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    var barHeightPx by remember { mutableIntStateOf(0) }
    val barHeight = with(LocalDensity.current) { barHeightPx.toDp() }
    var sheetOpen by rememberSaveable { mutableStateOf(false) }
    val clipboard = LocalClipboardManager.current
    // No haptic for a copy (4.7 keeps confirm for a saved note, a finished export, a ready Deep Dive): the check is the feedback.
    // The copy action turns to a check, and says "Readings copied", until the readings change (range, refresh).
    var copied by remember(model?.table) { mutableStateOf(false) }

    val loadingFirst = model == null && refreshing && sentimentError.isNullOrBlank()
    val showSkeleton = rememberShowSkeleton(loadingFirst)
    val state: Loadable<MacroStressModel> = when {
        model != null -> Loadable.Ready(model)
        !sentimentError.isNullOrBlank() -> Loadable.Failed(sentimentError)
        loadingFirst -> Loadable.Loading
        else -> Loadable.Empty(MacroStressCopy.EMPTY)
    }

    Box(Modifier.fillMaxSize()) {
        ThesisRefreshBox(
            refreshing = refreshing,
            onRefresh = refresh,
            modifier = Modifier.fillMaxSize(),
            indicatorTop = barHeight,
        ) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(scroll)
                    .padding(top = barHeight, bottom = padding.calculateBottomPadding() + ThesisSpace.x5)
                    .padding(horizontal = ThesisSpace.gutter),
            ) {
                StateCrossfade(
                    state = state,
                    onRetry = refresh,
                    failedSubject = MacroStressCopy.LOAD_SUBJECT,
                    loading = { if (showSkeleton) MacroSkeleton() },
                    empty = {
                        // The person turned off every input that has a reading: the way back is here.
                        val ownMix = official != null && weights.isNotEmpty()
                        EmptyState(
                            sentence = if (ownMix) MacroWeightCopy.EMPTY else MacroStressCopy.EMPTY,
                            how = if (ownMix) null else MacroStressCopy.EMPTY_HOW,
                            modifier = Modifier.padding(top = ThesisSpace.headerTop),
                            actionLabel = MacroWeightCopy.RESET.takeIf { ownMix },
                            onAction = onResetWeights,
                        )
                    },
                    failed = {
                        ErrorState(
                            title = KitCopy.couldNotLoad(MacroStressCopy.LOAD_SUBJECT),
                            cause = it.cause,
                            onRetry = refresh,
                            modifier = Modifier.padding(top = ThesisSpace.headerTop),
                        )
                    },
                ) { m ->
                    MacroBody(
                        model = m,
                        refreshFailed = !sentimentError.isNullOrBlank(),
                        onRetry = refresh,
                        onSelectRange = onSelectRange,
                        onOpenInfo = { sheetOpen = true },
                        customize = if (onWeight != null && official != null) ({
                            MacroWeightEntry(weights.isNotEmpty(), official.score, onOpen = { weighing = true })
                        }) else null,
                    )
                }
            }
        }
        ThesisTopBar(
            modifier = Modifier.onSizeChanged { barHeightPx = it.height },
            title = MacroStressCopy.TITLE,
            onBack = onBack,
            collapsed = collapsed,
            titleAlwaysVisible = true,
        ) {
            val tsv = model?.tsv
            if (tsv != null) {
                // The readings as tab-separated text, for a spreadsheet. A top bar action rather than a link floating
                // under the collapsed chart card; it moves beside "Show table" once ChartCard offers it (HANDOFF-F 9b).
                ThesisIconButton(
                    icon = if (copied) ThesisIcons.Check else ThesisIcons.Copy,
                    contentDescription = if (copied) MacroStressCopy.COPIED else MacroStressCopy.COPY_TABLE,
                    onClick = {
                        clipboard.setText(AnnotatedString(tsv))
                        copied = true
                    },
                )
            }
        }
    }

    if (sheetOpen && model != null) {
        SourceSheet(
            info = SourceInfo(
                metric = MacroStressCopy.SHEET_METRIC,
                definition = MacroStressCopy.SHEET_DEFINITION,
                form = MacroStressCopy.SHEET_FORM,
                period = model.asOfText?.let(MacroStressCopy::sheetPeriod),
                derivation = if (weights.isEmpty()) MacroStressCopy.SHEET_DERIVATION else MacroWeightCopy.DERIVATION,
                inputs = model.sheetInputs,
            ),
            onDismissRequest = { sheetOpen = false },
        )
    }
    if (weighing && official != null && onWeight != null) {
        MacroWeightSheet(official, weights, onWeight, onResetWeights, onDismiss = { weighing = false })
    }
}

@Composable
private fun MacroBody(
    model: MacroStressModel,
    refreshFailed: Boolean,
    onRetry: () -> Unit,
    onSelectRange: (Int) -> Unit,
    onOpenInfo: () -> Unit,
    customize: (@Composable () -> Unit)?,
) {
    Column(Modifier.fillMaxWidth()) {
        if (refreshFailed) {
            InlineBanner(
                text = MacroStressCopy.REFRESH_FAILED,
                tone = BannerTone.Attention,
                actionLabel = KitCopy.TRY_AGAIN,
                onAction = onRetry,
                modifier = Modifier.padding(top = ThesisSpace.headerTop),
            )
        }
        MacroHeader(model, onOpenInfo, Modifier.padding(top = ThesisSpace.headerTop))
        if (customize != null) {
            Spacer(Modifier.height(ThesisSpace.m))
            customize()
        }
        Spacer(Modifier.height(ThesisSpace.headerToSection))
        TrendSection(model, onSelectRange)
        Spacer(Modifier.height(ThesisSpace.sectionGapReading))
        FactorSection(model)
        model.past?.let {
            Spacer(Modifier.height(ThesisSpace.sectionGapReading))
            PastSection(it)
        }
        Spacer(Modifier.height(ThesisSpace.sectionGapReading))
        HowToRead()
    }
}

@Composable
private fun MacroHeader(model: MacroStressModel, onOpenInfo: () -> Unit, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    Column(modifier.fillMaxWidth()) {
        Eyebrow(MacroStressCopy.eyebrow(model.asOf?.let { MacroStressModels.nb(LocalFmt.current.shortDate(it)) }))
        Spacer(Modifier.height(ThesisSpace.s))
        Text(
            ledeText(model.leadClause, model.changeClause, p),
            // The page's heading: the bar names the screen, this sentence says what it found.
            modifier = Modifier.semantics { heading() },
            style = ThesisType.lede,
            color = p.ink2,
        )
        Spacer(Modifier.height(ThesisSpace.l))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier
                    .weight(1f)
                    .semantics(mergeDescendants = true) {
                        contentDescription = "${MacroStressCopy.SHEET_METRIC} ${model.scoreTextSpoken()}, ${model.label}"
                    },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.Bottom) {
                    // Final on first paint; a refresh that changes the score rolls it (4.6).
                    RollingNumber(
                        value = model.score,
                        format = { Fmt.score(it) },
                        style = ThesisType.capped(ThesisType.figure),
                        color = p.ink,
                        modifier = Modifier.alignByBaseline(),
                    )
                    Spacer(Modifier.width(ThesisSpace.s))
                    Text(
                        MacroStressCopy.OF_100,
                        modifier = Modifier.alignByBaseline(),
                        style = ThesisType.caption,
                        color = p.muted,
                    )
                }
                Spacer(Modifier.width(ThesisSpace.m))
                StatusBadge(model.label, model.tone)
            }
            ThesisIconButton(ThesisIcons.Info, contentDescription = MacroStressCopy.INFO, onClick = onOpenInfo)
        }
        Spacer(Modifier.height(ThesisSpace.xs))
        Row(Modifier.semantics(mergeDescendants = true) { }) {
            if (model.deltaText != null) {
                Text(model.deltaText, style = ThesisType.caption.tnum(), color = model.deltaTone.textColor(p))
                Spacer(Modifier.width(ThesisSpace.xs))
            }
            Text(
                model.deltaReference ?: MacroStressCopy.FIRST_READING,
                style = ThesisType.caption,
                color = p.muted,
            )
        }
        Spacer(Modifier.height(ThesisSpace.l))
        ScaleBar(
            value = model.score,
            segments = macroStressSegments(),
            contentDescription = "${MacroStressCopy.SHEET_METRIC} ${model.scoreTextSpoken()}, ${model.label}",
        )
        Spacer(Modifier.height(ThesisSpace.m))
        Text(MacroStressCopy.SCORE_LINE, style = ThesisType.bodySmall, color = p.ink2)
    }
}

private fun MacroStressModel.scoreTextSpoken(): String = "${Fmt.score(score)} ${MacroStressCopy.OF_100}"

@Composable
private fun TrendSection(model: MacroStressModel, onSelectRange: (Int) -> Unit) {
    val chartState = rememberLineChartState()
    // The ScaleBar above already names the three regimes; band labels inside the plot would sit on the line
    // wherever it runs through their band (HANDOFF-F 9a asks the kit to place them clear of it).
    val bands = remember { macroStressBands().map { it.copy(label = null) } }
    val values = model.chart.series.firstOrNull()?.values.orEmpty()
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.cardGap)) {
        SegmentedControl(
            options = MacroStressCopy.RANGES,
            selectedIndex = MacroStressRanges.indexOf(model.rangeDays).coerceAtLeast(0),
            onSelect = { i -> onSelectRange(MacroStressRanges[i]) },
        )
        ChartCard(
            title = model.chartTitle,
            fignum = 1,
            subtitle = model.chartSubtitle,
            source = MacroStressCopy.CHART_SOURCE,
            table = model.table,
            readout = {
                // The readout is one line (value, change, date): with the "since 26 Oct" basis that line no longer
                // fits at large font sizes, and the kit would break the date by character. The basis then goes (the
                // chart title already says where the window started), so the date keeps its place whole.
                val measurer = rememberTextMeasurer()
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val available = constraints.maxWidth
                    val gap = with(LocalDensity.current) { ThesisSpace.s.roundToPx() }
                    val withBasis = remember(model, available, measurer) {
                        val since = model.windowStartText
                        val last = values.lastOrNull { it?.isFinite() == true }
                        val first = values.firstOrNull { it?.isFinite() == true }
                        if (since == null || last == null || first == null) {
                            false
                        } else {
                            val change = MacroStressCopy.changeSinceStart(Fmt.pts(MacroStressModels.shownChange(first, last)), since)
                            val width = measurer.measure(Fmt.score(last), ThesisType.statValue).size.width +
                                measurer.measure(change, ThesisType.caption.tnum()).size.width +
                                measurer.measure(model.chart.xLabels.lastOrNull().orEmpty(), ThesisType.caption).size.width +
                                2 * gap
                            width <= available
                        }
                    }
                    LineChartReadout(
                        data = model.chart,
                        state = chartState,
                        valueFormat = { Fmt.score(it) },
                        // The kit's change runs from the window's first reading (or a two-finger window's first), so
                        // it names that basis; it is taken between the scores as shown, so 33 to 38 reads +5.
                        changeFormat = { d ->
                            val compare = chartState.compareRange
                            val from = if (compare != null) values.getOrNull(compare.first) else values.firstOrNull { it?.isFinite() == true }
                            val change = from?.let { MacroStressModels.shownChange(it, it + d) } ?: d
                            val since = model.windowStartText
                            if (since == null || compare != null || !withBasis) {
                                Fmt.pts(change)
                            } else {
                                MacroStressCopy.changeSinceStart(Fmt.pts(change), since)
                            }
                        },
                        changeTone = ::macroStressDeltaTone,
                    )
                }
            },
        ) {
            LineChart(
                data = model.chart,
                valueFormat = { Fmt.score(it) },
                height = ChartHeights.Featured,
                bands = bands,
                yRange = 0.0..SCORE_MAX,
                state = chartState,
                // Draws on once per reading date: back on Macro Stress the same day, the chart is complete (4.6).
                dataKey = model.asOf?.let { "macro-stress-$it" },
                summary = model.chartSummary,
            )
        }
    }
}

@Composable
private fun FactorSection(model: MacroStressModel) {
    val p = LocalThesisPalette.current
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(
            kicker = MacroStressCopy.FACTORS_KICKER,
            headline = model.factorHeadline,
            deck = model.factorDeck,
        )
        if (model.factors.isNotEmpty()) {
            Spacer(Modifier.height(ThesisSpace.m))
            RowGroup {
                model.factors.forEach { f -> row { FactorRow(f) } }
            }
        }
        if (model.sum != null) {
            Spacer(Modifier.height(ThesisSpace.m))
            Text(model.sum, style = ThesisType.bodySmall, color = p.ink2)
        }
        if (model.sources.isNotEmpty()) {
            Spacer(Modifier.height(ThesisSpace.s))
            Text(MacroStressCopy.sources(model.sources), style = ThesisType.caption, color = p.muted)
        }
    }
}

/** Where today stands in the years before it: the share of weeks with a lower score, a year ago, the highest and the lowest. */
@Composable
private fun PastSection(past: MacroPast) {
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(
            kicker = MacroStressCopy.PAST_KICKER,
            headline = MacroStressCopy.pastHeadline(past.higherThan, past.since.take(4)),
            deck = MacroStressCopy.PAST_DECK,
        )
        Spacer(Modifier.height(ThesisSpace.m))
        RowGroup {
            val points = listOfNotNull(
                past.yearAgo?.let { MacroStressCopy.PAST_YEAR_AGO to it },
                past.highest?.let { MacroStressCopy.PAST_HIGHEST to it },
                past.lowest?.let { MacroStressCopy.PAST_LOWEST to it },
            )
            points.forEach { (label, point) ->
                row {
                    DataRow(
                        label = label,
                        value = Fmt.score(point.score),
                        sub = MacroStressModels.parseDate(point.date)?.let { MacroStressModels.nb(Fmt.dateWithYear(it)) },
                        )
                }
            }
        }
    }
}

/** One part of the score: the kit DataRow (label and its numbers; its points over the change), what it is, a list meter below. */
@Composable
private fun FactorRow(f: MacroFactor) {
    // One stop for TalkBack: the label, the rating, its pressure word and the change with its date.
    Column(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = f.spoken }) {
        DataRow(
            label = f.label,
            value = f.scoreText,
            delta = f.changeText,
            deltaTone = f.changeTone,
            sub = listOfNotNull(f.sub, f.means).joinToString("\n").ifEmpty { null },
        )
        Meter(
            (f.score / SCORE_MAX).toFloat(),
            Modifier
                .padding(horizontal = ThesisSpace.l)
                .padding(bottom = ThesisSpace.rowPaddingV),
        )
    }
}

/** "How is this worked out?": a row that expands in place into the explanation (`animateContentSize`, `spatial`). */
@Composable
private fun HowToRead() {
    val reduced = LocalReducedMotion.current
    var open by rememberSaveable { mutableStateOf(false) }
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (reduced) Modifier else Modifier.animateContentSize(ThesisMotion.spatial())),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.s),
    ) {
        RowGroup {
            row(dividerInset = ThesisSpace.l) {
                ActionRow(
                    icon = ThesisIcons.Info,
                    title = MacroStressCopy.HOW_TITLE,
                    caption = MacroStressCopy.HOW_CAPTION,
                    onClick = { open = !open },
                    modifier = Modifier.semantics { stateDescription = if (open) MacroStressCopy.EXPANDED else MacroStressCopy.COLLAPSED },
                )
            }
        }
        if (open) Callout(MacroStressCopy.HOW_BODY)
    }
}

/** The first load's skeleton: the header's lines, the range control's place and the chart card. */
@Composable
private fun MacroSkeleton() {
    ShimmerHost {
        Column(
            Modifier.fillMaxWidth().padding(top = ThesisSpace.headerTop),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.m),
        ) {
            SkeletonText(ThesisType.eyebrow, widthFraction = SKELETON_EYEBROW)
            SkeletonText(ThesisType.lede, widthFraction = SKELETON_LEDE)
            SkeletonText(ThesisType.figure, widthFraction = SKELETON_FIGURE)
            SkeletonBlock(Modifier.fillMaxWidth().height(ThesisSpace.s))
            Spacer(Modifier.height(ThesisSpace.m))
            SkeletonBlock(Modifier.fillMaxWidth().height(ThesisSpace.touchMin))
            SkeletonChart()
        }
    }
}

private const val SKELETON_EYEBROW = 0.4f
private const val SKELETON_LEDE = 0.85f
private const val SKELETON_FIGURE = 0.25f
