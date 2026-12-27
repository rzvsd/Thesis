package com.thesis.mobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.ScenarioStressImpactView
import com.thesis.mobile.model.ScenarioStressRunView
import com.thesis.mobile.model.ScenarioStressSetup
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.ui.charts.kit.ChartCard
import com.thesis.mobile.ui.charts.kit.RankedBar
import com.thesis.mobile.ui.charts.kit.RankedBars
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.CardVariant
import com.thesis.mobile.ui.components.EmptyState
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.KpiGrid
import com.thesis.mobile.ui.components.KpiSpec
import com.thesis.mobile.ui.components.Loadable
import com.thesis.mobile.ui.components.RunBar
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.SkeletonKpiGrid
import com.thesis.mobile.ui.components.StateCrossfade
import com.thesis.mobile.ui.components.StatusBadge
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.StressTuneCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import java.net.URI
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/*
 * The Stress test (DESIGN-DIRECTION 5.20): pick one macro shock, run it across the names you follow, and read which
 * name it touches first. Header with the names count, a Pro gate for everyone else, the scenario cards (radio
 * group), a run bar at the bottom, then the results: KPIs, ranked stress bars (descending, toned by level, scale
 * stated, two lines each: score, then the rationale), a by-name list that carries no figure (each score is said
 * once, by its bar) and holds each name's break badge, its evidence and the Name page, and guardrails as plain
 * callouts.
 * Removed: duplicated title, "Reopen run", the always-amber "Critical: 0", `%.2f` scores and the two spinners.
 */

// ---- Pure model (unit-tested)

/** A stress score as 0 to 100: the contract sends 0..1; a value already above 1 is taken as 0..100. */
internal fun stressScore100(raw: Double): Double? {
    if (raw.isNaN() || raw.isInfinite()) return null
    val scaled = if (raw <= 1.0) raw * 100.0 else raw
    return scaled.coerceIn(0.0, 100.0)
}

/** Impact level → tone: critical/high Unfavourable, elevated/watch Attention, none Neutral, unknown Unknown. */
internal fun stressTone(level: String?): Tone = when (level?.trim()?.lowercase()) {
    "critical", "high" -> Tone.Unfavourable
    "elevated", "watch" -> Tone.Attention
    "none" -> Tone.Neutral
    else -> Tone.Unknown
}

/** Thesis break likelihood → badge text and tone (very high/high: likely; moderate: possible; low: unlikely). */
internal fun breakBadge(likelihood: String?): PhaseBadge? = when (likelihood?.trim()?.lowercase()?.replace(' ', '_')) {
    "very_high", "high" -> PhaseBadge(ResearchCopy.BREAK_LIKELY, Tone.Unfavourable)
    "moderate", "medium" -> PhaseBadge(ResearchCopy.BREAK_POSSIBLE, Tone.Attention)
    "low", "very_low" -> PhaseBadge(ResearchCopy.BREAK_UNLIKELY, Tone.Neutral)
    null, "" -> null
    else -> PhaseBadge(ResearchCopy.humanize(likelihood) ?: likelihood, Tone.Unknown)
}

/** One name's result, ready to draw. [evidence] keeps web links only (ids are never rendered). */
@Immutable
internal data class StressRow(
    val ticker: String,
    val score: Double?,
    val scoreText: String,
    val rationale: String?,
    val tone: Tone,
    val impact: String,
    val breakBadge: PhaseBadge?,
    val evidence: List<String>,
)

private val webLink = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE)

/**
 * The run's impacts as rows, sorted by stress score descending (missing scores last, ties by ticker), each with its
 * one-line rationale. This is the order of the chart and the by-name list.
 */
internal fun stressRows(run: ScenarioStressRunView): List<StressRow> =
    run.impacts
        .map { it.toRow() }
        .sortedWith(compareBy<StressRow>({ it.score == null }, { -(it.score ?: 0.0) }, { it.ticker }))

private fun ScenarioStressImpactView.toRow(): StressRow {
    val score = stressScore100(stressScore)
    return StressRow(
        ticker = ticker.trim().uppercase(),
        score = score,
        scoreText = Fmt.score(score),
        // Runs stored before the plain-copy fix end with ", giving a stress score of 0.98": the bar already shows it.
        rationale = rationale.trim().lineSequence().firstOrNull { it.isNotBlank() }?.trim()
            ?.substringBefore(", giving a stress score of")?.trim()?.ifBlank { null },
        tone = stressTone(impactLevel),
        impact = ResearchCopy.impactWord(impactLevel),
        breakBadge = breakBadge(thesisBreakLikelihood),
        evidence = evidenceRefs.map { it.trim() }.filter { webLink.matches(it) }.distinct(),
    )
}

/**
 * The rows as two-line bars for [RankedBars] (5.20): the score, then the rationale as the bar's second line. The
 * "By name" list under the chart repeats neither: it holds the badges, evidence and the Name page only, until the
 * kit's bars take a row tap and a badge (HANDOFF-E).
 */
internal fun stressBars(rows: List<StressRow>): List<RankedBar> =
    rows.map { RankedBar(label = it.ticker, value = it.score, valueText = it.scoreText, rationale = it.rationale, tone = it.tone) }

/**
 * "Copy as table": tab-separated, a header line then one line per name in rank order. The score is a plain number
 * (0 to 100, the scale in its header) that a spreadsheet reads as a number; a missing score or break likelihood is
 * an empty cell.
 */
internal fun stressTsv(rows: List<StressRow>): String = buildString {
    append(listOf(ResearchCopy.TABLE_TICKER, ResearchCopy.TABLE_SCORE, ResearchCopy.TABLE_IMPACT, ResearchCopy.TABLE_BREAK).joinToString("\t"))
    rows.forEach { r ->
        append('\n')
        append(listOf(r.ticker, rawCell(r.score, 0), r.impact, r.breakBadge?.text.orEmpty()).joinToString("\t") { it.replace('\t', ' ') })
    }
}

/**
 * The one badge a "By name" row carries: the thesis-break likelihood, unless it is "unlikely" (the common case, so
 * it would repeat on most rows). The impact level is not repeated: the score's colour says it (V3).
 */
internal fun stressRowBadge(row: StressRow): PhaseBadge? = row.breakBadge?.takeIf { it.text != ResearchCopy.BREAK_UNLIKELY }

/** The run's as-of date as "Mon 24 Nov" (a date or an instant on the wire); null when unreadable. */
internal fun stressAsOf(raw: String?, fmt: Fmt, zone: ZoneId): String? {
    val value = raw?.trim()?.ifBlank { null } ?: return null
    parseInstant(value)?.let { return fmt.marketDate(it.atZone(zone).toLocalDate()) }
    return runCatching { fmt.marketDate(LocalDate.parse(value.take(10))) }.getOrNull()
}

private fun hostOf(url: String): String = runCatching { URI(url).host?.removePrefix("www.") }.getOrNull() ?: url

// ---- Screen

/**
 * The Stress test. Draws its own top bar (back, "Stress test", Copy as table once a run is in); the shell gives
 * it none (HANDOFF-E). [onOpenName] opens a name's Name page ("Open NVDA" in an opened row; hidden while null).
 * Nothing on this screen builds a report, and the "Reopen run" button is gone (5.20). With [onBack] null there is no
 * back arrow.
 */
@Composable
fun ScenarioStressScreen(
    templates: List<ScenarioStressTemplateView>,
    selectedScenarioId: String?,
    run: ScenarioStressRunView?,
    templatesError: String?,
    runError: String?,
    isLoadingTemplates: Boolean,
    isRunning: Boolean,
    /** The companies a run reads: the person's pick, else the names they follow. */
    companies: List<String>,
    onRefreshTemplates: () -> Unit,
    onSelectTemplate: (String) -> Unit,
    onRunScenario: (String?) -> Unit,
    onBack: (() -> Unit)? = null,
    padding: PaddingValues = PaddingValues(),
    onOpenName: ((ticker: String) -> Unit)? = null,
    /** The sizes the person set, by scenario id. */
    shocks: Map<String, Double> = emptyMap(),
    /** Sets the size of a scenario's shock; null hides the slider. */
    onShock: ((template: ScenarioStressTemplateView, size: Double) -> Unit)? = null,
    /** Opens the page that picks the companies; null hides that row. */
    onPickCompanies: (() -> Unit)? = null,
    /** The run this page was opened on (an alert's): it shows whatever companies it was made for. */
    openedRunId: String? = null,
    /** Opens Compare with these companies ticked; null hides the row under a result. */
    onCompare: ((tickers: List<String>) -> Unit)? = null,
    zone: ZoneId = ZoneId.systemDefault(),
) {
    val fmt = LocalFmt.current
    val haptics = rememberHaptics()
    val clipboard = LocalClipboardManager.current
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    val active = templates.filter { it.active }.ifEmpty { templates }
    val selected = active.firstOrNull { it.scenarioId == selectedScenarioId }
    // A re-run clears the run while it loads. During a re-run the user started on the same scenario, the last result
    // stays on screen until the new one is in, so the page does not shrink to a skeleton and jump up. After a failed
    // re-run it stays under the "previous result" banner. A result of another scenario is never shown.
    var lastRun by remember { mutableStateOf(run) }
    var revealResults by remember { mutableStateOf(false) }
    LaunchedEffect(run, isRunning, runError) {
        if (run != null) lastRun = run else if (!isRunning && runError.isNullOrBlank()) lastRun = null
    }
    val failed = !isRunning && !runError.isNullOrBlank()
    val shownRun = (run ?: lastRun?.takeIf {
        it.run.scenarioId == selectedScenarioId && ((isRunning && revealResults) || failed)
    })?.takeIf { runBelongs(it, companies, openedRunId) }
    val rows = remember(shownRun) { shownRun?.let(::stressRows).orEmpty() }
    // A size or companies changed after the run on screen: said over its results. The run keeps what it was started
    // with, so this also holds after a visit to the page that picks the companies.
    val changed = shownRun?.setup?.let { it != ScenarioStressSetup(selected?.let { s -> shockSize(s, shocks) }, companies) } == true
    // Another set of companies than the page is set to: its result names them, so it is never read as theirs.
    val others = shownRun?.let(::testedCompanies)?.takeIf { !sameCompanies(it, companies) }
    val runSelected = {
        revealResults = selected != null
        onRunScenario(selected?.scenarioId)
    }
    var copied by remember(shownRun) { mutableStateOf(false) }
    // After a run the user started, the results are brought into view (under the top bar) once they are laid out.
    var resultsTop by remember { mutableIntStateOf(0) }
    val reduced = LocalReducedMotion.current
    LaunchedEffect(isRunning, run?.run?.scenarioRunId) {
        if (!revealResults || isRunning) return@LaunchedEffect
        revealResults = false
        if (run == null) return@LaunchedEffect
        withTimeoutOrNull(600) { snapshotFlow { scroll.maxValue }.first { it >= resultsTop } }
        val target = resultsTop.coerceAtMost(scroll.maxValue)
        if (reduced) scroll.scrollTo(target) else scroll.animateScrollTo(target)
    }

    ResearchBarPage(
        title = ResearchCopy.STRESS_TITLE,
        onBack = onBack,
        padding = padding,
        collapsed = collapsed,
        actions = {
            if (shownRun != null && rows.isNotEmpty()) {
                ThesisIconButton(
                    icon = if (copied) ThesisIcons.Check else ThesisIcons.Copy,
                    contentDescription = if (copied) ResearchCopy.COPIED else ResearchCopy.COPY_TABLE,
                    onClick = {
                        // No haptic for a copy (4.7): the Copied check is the feedback.
                        clipboard.setText(AnnotatedString(stressTsv(rows)))
                        copied = true
                    },
                )
            }
        },
        bottomBar = if (active.isNotEmpty()) {
            {
                RunBar(
                    label = selected?.let { ResearchCopy.runLabel(shockTitle(it, shocks), companies) } ?: ResearchCopy.PICK_SCENARIO,
                    onClick = {
                        haptics.press()
                        // Only a run that starts brings the results into view (no scenario starts none).
                        runSelected()
                    },
                    // With no company there is nothing to run, and the caption says so.
                    caption = ResearchCopy.RUN_NEEDS_NAMES.takeIf { companies.isEmpty() },
                    enabled = selected != null && !isRunning && companies.isNotEmpty(),
                    loading = isRunning,
                )
            }
        } else {
            null
        },
    ) { inner ->
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .researchWidth(data = true)
                .padding(top = inner.calculateTopPadding() + ThesisSpace.headerTop, bottom = inner.calculateBottomPadding())
                .padding(horizontal = ThesisSpace.gutter),
        ) {
            ScreenHeader(title = ResearchCopy.STRESS_TITLE, deck = ResearchCopy.stressDeck(companies))
            Spacer(Modifier.height(ThesisSpace.headerToSection))
            if (onPickCompanies != null) {
                StressCompanies(companies, onPickCompanies)
                Spacer(Modifier.height(ThesisSpace.sectionGapData))
            }
            SectionHeader(
                kicker = ResearchCopy.SCENARIOS_KICKER,
                headline = if (active.isEmpty()) ResearchCopy.PICK_SCENARIO else ResearchCopy.scenariosHeadline(active.size),
            )
            Spacer(Modifier.height(ThesisSpace.m))
            when {
                active.isEmpty() && isLoadingTemplates -> {
                    SkeletonCard(bodyLines = 1)
                    Spacer(Modifier.height(ThesisSpace.cardGap))
                    SkeletonCard(bodyLines = 1)
                }
                active.isEmpty() && !templatesError.isNullOrBlank() -> ErrorState(
                    title = KitCopy.couldNotLoad(ResearchCopy.SCENARIOS_FAILED),
                    cause = templatesError,
                    onRetry = onRefreshTemplates,
                )
                active.isEmpty() -> EmptyState(
                    sentence = ResearchCopy.NO_SCENARIOS,
                    how = ResearchCopy.NO_SCENARIOS_HOW,
                    icon = ThesisIcons.ScenarioStress,
                    actionLabel = KitCopy.TRY_AGAIN,
                    onAction = onRefreshTemplates,
                )
                else -> TemplateCards(
                    templates = active,
                    selectedId = selected?.scenarioId,
                    enabled = !isRunning,
                    shocks = shocks,
                    onShock = onShock,
                    onSelect = {
                        haptics.segment()
                        onSelectTemplate(it)
                    },
                )
            }

            Spacer(Modifier.height(ThesisSpace.sectionGapData))
            Spacer(Modifier.onPlaced { resultsTop = it.positionInParent().y.roundToInt() })
            val results: Loadable<ScenarioStressRunView> = when {
                shownRun != null -> Loadable.Ready(shownRun)
                isRunning -> Loadable.Loading
                !runError.isNullOrBlank() -> Loadable.Failed(runError, retryable = selected != null)
                else -> Loadable.Empty(ResearchCopy.NO_RUN)
            }
            if (shownRun != null && failed) {
                InlineBanner(text = ResearchCopy.RUN_STALE, tone = BannerTone.Attention)
                Spacer(Modifier.height(ThesisSpace.m))
            }
            if (others != null && !isRunning) {
                InlineBanner(text = StressTuneCopy.otherCompanies(others))
                Spacer(Modifier.height(ThesisSpace.m))
            } else if (changed && !failed && !isRunning) {
                InlineBanner(text = StressTuneCopy.CHANGED_SINCE_RUN)
                Spacer(Modifier.height(ThesisSpace.m))
            }
            StateCrossfade(
                state = results,
                onRetry = runSelected,
                loading = { ResultsSkeleton() },
                empty = {
                    // With no scenario on screen (none loaded, or the load failed) the how-line would point at a
                    // list that is not there: the scenarios section above already says what happened.
                    if (active.isNotEmpty()) {
                        EmptyState(sentence = ResearchCopy.NO_RUN, how = ResearchCopy.NO_RUN_HOW, icon = ThesisIcons.ScenarioStress)
                    }
                },
                failed = {
                    ErrorState(
                        title = ResearchCopy.RUN_FAILED,
                        cause = it.cause,
                        onRetry = if (it.retryable) runSelected else null,
                    )
                },
            ) { ready ->
                Column {
                    StressResults(
                        run = ready,
                        rows = rows,
                        fmt = fmt,
                        zone = zone,
                        onOpenName = onOpenName,
                    )
                    if (onCompare != null && rows.isNotEmpty()) {
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        // Hit hardest first, as many as a comparison takes.
                        CompareTheseRow { onCompare(rows.map { it.ticker }.take(ResearchSettings.COMPARE_MAX)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun TemplateCards(
    templates: List<ScenarioStressTemplateView>,
    selectedId: String?,
    enabled: Boolean,
    shocks: Map<String, Double>,
    onShock: ((template: ScenarioStressTemplateView, size: Double) -> Unit)?,
    onSelect: (String) -> Unit,
) {
    val p = LocalThesisPalette.current
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.cardGap)) {
        templates.forEach { template ->
            val isSelected = template.scenarioId == selectedId
            val interaction = remember { MutableInteractionSource() }
            ThesisCard(
                modifier = Modifier
                    .thesisPress(interaction, enabled = enabled)
                    .selectable(
                        selected = isSelected,
                        enabled = enabled,
                        role = Role.RadioButton,
                        interactionSource = interaction,
                        indication = null,
                        onClick = { onSelect(template.scenarioId) },
                    ),
                variant = if (isSelected) CardVariant.Selected else CardVariant.Plain,
                // The Selected variant draws its check in the eyebrow row; give that row a word instead of a gap.
                eyebrow = if (isSelected) ResearchCopy.SELECTED_SCENARIO else null,
                title = shockTitle(template, shocks),
            ) {
                val line = template.summary.ifBlank { template.hypothesis }.trim()
                if (line.isNotEmpty()) Text(line, style = ThesisType.bodySmall, color = p.ink2)
            }
            val shock = template.shock
            val size = shockSize(template, shocks)
            if (isSelected && shock != null && size != null && onShock != null) {
                StressShock(shock, size, onSize = { onShock(template, it) }, enabled = enabled)
            }
        }
    }
}

@Composable
private fun ResultsSkeleton() {
    SkeletonKpiGrid()
    Spacer(Modifier.height(ThesisSpace.cardGap))
    SkeletonCard(bodyLines = 5)
}

/** A stress score runs to 100, and so does its bar: 74 never fills the row. */
private const val STRESS_FULL = 100.0

@Composable
private fun StressResults(
    run: ScenarioStressRunView,
    rows: List<StressRow>,
    fmt: Fmt,
    zone: ZoneId,
    onOpenName: ((String) -> Unit)?,
) {
    val p = LocalThesisPalette.current
    val header = run.run
    val asOf = stressAsOf(header.asOf, fmt, zone)
    val impacted = header.impactedNames.coerceAtLeast(0)
    val scored = rows.count { it.score != null }
    val top = rows.firstOrNull { it.score != null && it.tone != Tone.Neutral }?.ticker

    SectionHeader(kicker = ResearchCopy.RESULTS_KICKER, headline = ResearchCopy.resultsHeadline(top, impacted, header.totalNames, scored))
    // A company that is not among the rows was not tested either.
    val allTested = scored >= header.totalNames
    if (scored > 0 && !allTested) {
        Spacer(Modifier.height(ThesisSpace.s))
        Text(ResearchCopy.tested(scored, header.totalNames), style = ThesisType.body, color = p.ink2)
    }
    // Runs stored before the plain-copy fix carry a summary that only repeats the counts ("followed name(s)").
    if (header.summary.isNotBlank() && !header.summary.contains("followed name(s)")) {
        Spacer(Modifier.height(ThesisSpace.s))
        Text(header.summary.trim(), style = ThesisType.story, color = p.ink2)
    }
    if (header.status.equals("degraded", ignoreCase = true)) {
        Spacer(Modifier.height(ThesisSpace.m))
        InlineBanner(text = ResearchCopy.RUN_DEGRADED, tone = BannerTone.Attention)
    }
    // No score, no counts: "0 of 1" would read as a company the event does not touch.
    if (scored > 0) {
        Spacer(Modifier.height(ThesisSpace.m))
        // Two KPIs, one row: the as-of date is on the chart's source line, and a third tile left an empty fourth cell
        // (a deviation from 5.20's three KPIs, noted in HANDOFF-E). Critical stays neutral: KpiSpec cannot tone its
        // value yet (requested from WP-K).
        KpiGrid(
            items = listOf(
                KpiSpec(ResearchCopy.KPI_AFFECTED, ResearchCopy.ofTotal(impacted, scored.coerceAtLeast(impacted))),
                KpiSpec(ResearchCopy.KPI_CRITICAL, Fmt.number(header.criticalNames.toLong())),
            ),
        )
    }

    if (rows.isNotEmpty()) {
        Spacer(Modifier.height(ThesisSpace.cardGap))
        ChartCard(
            title = ResearchCopy.STRESS_CHART_TITLE,
            source = asOf?.let(ResearchCopy::stressSource),
        ) {
            RankedBars(
                items = stressBars(rows),
                full = STRESS_FULL,
                scaleLabel = ResearchCopy.STRESS_SCALE,
                dataKey = header.scenarioRunId,
            )
        }

        Spacer(Modifier.height(ThesisSpace.sectionGapData))
        SectionHeader(kicker = ResearchCopy.BY_NAME, headline = ResearchCopy.byNameHeadline(rows.count { stressRowBadge(it) != null }, allTested))
        Spacer(Modifier.height(ThesisSpace.m))
        // Only the names with something to add to the bars above (a break badge or sources) get a row; the rest are
        // one line of ticker links, so the list does not repeat the chart (until RankedBars takes a row tap, HANDOFF-E).
        val (listed, plain) = rows.partition(::stressRowHasDetail)
        if (listed.isNotEmpty()) {
            ThesisCard {
                // One column inside the card, so the rows sit 48 dp apart with a hairline, not the card's block gap.
                Column {
                    listed.forEachIndexed { i, row ->
                        if (i > 0) ThesisDivider()
                        StressNameRow(row = row, onOpenName = onOpenName)
                    }
                }
            }
        }
        if (plain.isNotEmpty() && onOpenName != null) {
            if (listed.isNotEmpty()) Spacer(Modifier.height(ThesisSpace.s))
            TickerLinkLine(plain.map { it.ticker to it.ticker }, onOpenName)
        }
    }

    val guardrails = run.ruleSuggestions.filter { it.conditionText.isNotBlank() }
    if (guardrails.isNotEmpty()) {
        Spacer(Modifier.height(ThesisSpace.sectionGapData))
        SectionHeader(kicker = ResearchCopy.GUARDRAILS_KICKER, headline = ResearchCopy.guardrailsHeadline(guardrails.size))
        Spacer(Modifier.height(ThesisSpace.m))
        Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            // The rationale is the same for every suggestion, so it is not drawn under each callout.
            guardrails.forEach { g ->
                Callout(ResearchCopy.guardrailLine(g.ticker.trim().uppercase(), g.conditionText.trim()))
            }
        }
    }
}

/** A By name row earns its own line only with a break badge or sources: the bar above already says the rest. */
internal fun stressRowHasDetail(row: StressRow): Boolean = stressRowBadge(row) != null || row.evidence.isNotEmpty()

/**
 * A name's line in "By name": the ticker, its break badge (only when a break is possible or likely,
 * [stressRowBadge]) and how many sources back it (when any). No score and no rationale: the bar above says both once.
 * Tapping opens its evidence links and "Open AAPL" (the Name page, when [onOpenName] is set). A disclosure, not a
 * switch: clickable with an Expanded/Collapsed state, so TalkBack does not also read on/off. No haptic on open:
 * toggle() is for follow and notification switches (4.7).
 */
@Composable
private fun StressNameRow(row: StressRow, onOpenName: ((String) -> Unit)?) {
    val p = LocalThesisPalette.current
    val uri = LocalUriHandler.current
    var open by remember(row.ticker) { mutableStateOf(false) }
    val interaction = remember { MutableInteractionSource() }
    val badge = stressRowBadge(row)
    Column(Modifier.fillMaxWidth()) {
        val name: @Composable () -> Unit = {
            // The level is said by the bar's colour on screen; TalkBack hears it in words here.
            Text(
                row.ticker,
                style = ThesisType.rowTitle,
                color = p.ink,
                modifier = Modifier.semantics { contentDescription = "${row.ticker}, ${row.impact}" },
            )
            badge?.let { StatusBadge(it.text, it.tone) }
        }
        val more: @Composable () -> Unit = {
            // Only a count worth reading: "No sources" on most rows would repeat down the list (the opened row says it).
            if (row.evidence.isNotEmpty()) {
                Text(ResearchCopy.sourcesCount(row.evidence.size), style = ThesisType.caption, color = p.muted)
            }
            Text(
                if (open) ResearchCopy.HIDE else ResearchCopy.SHOW,
                style = ThesisType.caption,
                color = p.accent,
                modifier = Modifier.clearAndSetSemantics { },
            )
        }
        val target = Modifier
            .fillMaxWidth()
            .heightIn(min = ThesisSpace.rowMinCompact)
            .thesisPress(interaction)
            .clickable(
                interactionSource = interaction,
                indication = null,
                role = Role.Button,
                onClickLabel = if (open) ResearchCopy.HIDE else ResearchCopy.SHOW,
                onClick = { open = !open },
            )
            .semantics(mergeDescendants = true) {
                stateDescription = if (open) ResearchCopy.EXPANDED else ResearchCopy.COLLAPSED
            }
        // At a large text size the badge takes the line, so the count and "Show" go under it.
        if (LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE) {
            Column(target.padding(vertical = ThesisSpace.s), verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
                StressLine { name() }
                StressLine { more() }
            }
        } else {
            Row(target, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                name()
                Spacer(Modifier.weight(1f))
                more()
            }
        }
        if (open) {
            if (row.evidence.isEmpty()) {
                Text(
                    ResearchCopy.NO_EVIDENCE,
                    style = ThesisType.caption,
                    color = p.muted,
                    modifier = Modifier.padding(bottom = ThesisSpace.s),
                )
            }
            row.evidence.forEach { link ->
                ActionRow(
                    icon = ThesisIcons.Document,
                    title = hostOf(link),
                    caption = ResearchCopy.EVIDENCE,
                    external = true,
                    onClick = { runCatching { uri.openUri(link) } },
                )
            }
            if (onOpenName != null) {
                ActionRow(icon = ThesisIcons.Names, title = ResearchCopy.openName(row.ticker), onClick = { onOpenName(row.ticker) })
            }
        }
    }
}

@Composable
private fun StressLine(content: @Composable () -> Unit) =
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) { content() }
