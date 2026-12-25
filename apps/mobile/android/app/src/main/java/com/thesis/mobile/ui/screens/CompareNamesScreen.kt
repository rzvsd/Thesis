package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.ValueDisciplineView
import com.thesis.mobile.ui.charts.kit.ChartCard
import com.thesis.mobile.ui.charts.kit.LineChart
import com.thesis.mobile.ui.charts.kit.LineChartData
import com.thesis.mobile.ui.charts.kit.SmallMultiple
import com.thesis.mobile.ui.charts.kit.SmallMultiples
import com.thesis.mobile.ui.charts.kit.legendFor
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.components.EmptyState
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.SourceSheet
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.YearMonth
import java.time.ZoneId

/** From this font scale the top bar's one-line subtitle can no longer hold all the tickers. */
private const val LARGE_FONT_SCALE = 1.3f

// ---- Screen

/**
 * Compare companies (DESIGN-DIRECTION 5.26), the primary compare: 2 to 5 tickers side by side, from each company's
 * latest Deep Dive, else from the yearly figures it gave the SEC (never builds). One `CompareTable` with tickers as
 * columns, the subject column (the first ticker) in accent; the [rows] the person picked; the median in the last
 * column. [onCustomize] opens the page that picks companies and rows. [CompareSortBar] over the table names the number
 * it is sorted by and changes it; a tap on a column header sorts too, by the row last tapped. A tap on a figure opens
 * its source. A company whose figures did not load says so in its header, with "Try again" there. "Show chart": sales
 * indexed (first common year = 100) or side by side. "Copy as table" puts TSV on the clipboard.
 *
 * Draws its own top bar (its name and the tickers); the shell gives it none (HANDOFF-E). Frozen report figures: no
 * motion beyond the push.
 */
@Composable
fun CompareNamesScreen(
    state: CompareNamesState?,
    onBack: () -> Unit,
    padding: PaddingValues = PaddingValues(),
    disciplines: Map<String, ValueDisciplineView?> = emptyMap(),
    /** Ticker to the month its latest fiscal year ended (header "FY Sep-25"); empty until the payload has it. */
    fiscalYearEnds: Map<String, YearMonth> = emptyMap(),
    onRetry: () -> Unit = {},
    onBuildReport: (ticker: String) -> Unit = {},
    /** Opens Name(ticker); null hides the ticker links under the table (column headers sort, 5.26). */
    onOpenName: ((ticker: String) -> Unit)? = null,
    /** Opens a column's report from its figure's source sheet; null leaves the sheet without the link. */
    onOpenReport: ((reportId: String, ticker: String) -> Unit)? = null,
    rows: List<NameMetric> = NameMetric.Usual,
    onCustomize: (() -> Unit)? = null,
    initialSortMetric: NameMetric? = null,
    initialShowChart: Boolean = false,
    initialChartMode: Int = 0,
    zone: ZoneId = ZoneId.systemDefault(),
) {
    val p = LocalThesisPalette.current
    val fmt = LocalFmt.current
    val clipboard = LocalClipboardManager.current
    val uri = LocalUriHandler.current
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    val fontScale = LocalDensity.current.fontScale
    var sortMetric by rememberSaveable { mutableStateOf(initialSortMetric) }
    var highFirst by rememberSaveable { mutableStateOf(true) }
    // The row the next header tap sorts by: the last row whose figure was tapped, else the row the title speaks of.
    var pickedRow by rememberSaveable { mutableStateOf(initialSortMetric) }
    var showChart by rememberSaveable { mutableStateOf(initialShowChart) }
    var chartMode by rememberSaveable { mutableStateOf(initialChartMode) }
    var source by remember { mutableStateOf<SourceInfo?>(null) }

    val tickers = state?.tickers.orEmpty()
    val subject = tickers.firstOrNull().orEmpty()
    val others = tickers.drop(1)
    val base = remember(state, disciplines, fiscalYearEnds) { state?.let { compareNameColumns(it, disciplines, fiscalYearEnds) }.orEmpty() }
    val sortable = remember(base, rows) { sortOptions(base, rows) }
    // A number the person has since left out of the table no longer orders it.
    val sorted = sortMetric?.takeIf { it in sortable }
    val columns = remember(base, sorted, highFirst) { sortColumns(base, sorted, highFirst) }
    val leftOut = state?.let(::leftOutNames).orEmpty()
    val nextSort = pickedRow?.takeIf { it in sortable } ?: sortMetricFor(base, rows)
    val model = remember(columns, rows) { if (columns.isEmpty()) null else compareNamesTable(columns, rows) }
    // No haptic for a copy (4.7 keeps confirm for a saved note, a finished export, a ready Deep Dive): the check is the feedback.
    // Keyed on what was copied: after a re-sort or new data the clipboard holds the old table, so the check goes.
    var copied by remember(columns, rows) { mutableStateOf(false) }
    // Copy as table only once there are figures to copy (not in the error state, where every cell is blank).
    val canCopy = model != null && state?.isLoading == false && base.any { it.figures != null }
    val copy = {
        clipboard.setText(AnnotatedString(compareNamesTsv(columns, fmt, zone, rows)))
        copied = true
    }

    ResearchBarPage(
        title = ResearchCopy.COMPARE,
        subtitle = ResearchCopy.compareNamesSubtitle(subject, others),
        titleAlwaysVisible = true,
        onBack = onBack,
        padding = padding,
        collapsed = collapsed,
        actions = {
            // The one Copy as table entry (5.26 overflow action); the icon turns to a check once it is copied.
            if (canCopy) {
                ThesisIconButton(
                    if (copied) ThesisIcons.Check else ThesisIcons.Copy,
                    contentDescription = if (copied) ResearchCopy.COPIED else ResearchCopy.COPY_TABLE,
                    onClick = copy,
                )
            }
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
            // Fewer than two names: the empty state says so, no header with an empty title.
            if (tickers.size >= 2) {
                val headline = if (state?.isLoading == false) compareNamesHeadline(columns, rows) else null
                ScreenHeader(
                    eyebrow = ResearchCopy.COMPARE_THESE,
                    title = headline ?: ResearchCopy.compareNamesTitle(subject, others),
                    deck = if (base.any { it.figures != null } && base.filter { it.figures != null }.all { it.fyEnd != null }) {
                        ResearchCopy.COMPARE_NAMES_DECK_YEAR_ENDS
                    } else {
                        ResearchCopy.COMPARE_NAMES_DECK
                    },
                    // At a large font scale the bar's one-line subtitle ellipsizes ("AAPL with MSFT, COST, N…"):
                    // the header then names every compared ticker, since the title is the result, not the names.
                    meta = ResearchCopy.compareNamesTitle(subject, others)
                        .takeIf { headline != null && fontScale >= LARGE_FONT_SCALE },
                )
                if (onCustomize != null) {
                    Spacer(Modifier.height(ThesisSpace.m))
                    SecondaryButton(ResearchSetupCopy.CUSTOMIZE, onClick = onCustomize, leadingIcon = ThesisIcons.Small.Customize)
                    Spacer(Modifier.height(ThesisSpace.m))
                } else {
                    Spacer(Modifier.height(ThesisSpace.headerToSection))
                }
            }
            when {
                state == null || tickers.size < 2 -> EmptyState(
                    sentence = ResearchSetupCopy.PICK_TWO,
                    how = ResearchCopy.COMPARE_NAMES_TOO_FEW_HOW,
                    icon = ThesisIcons.Compare,
                    actionLabel = ResearchCopy.PICK_COMPANIES.takeIf { onCustomize != null },
                    onAction = onCustomize,
                )
                state.isLoading -> {
                    SkeletonCard(bodyLines = 6)
                }
                base.none { it.figures != null } && (state.error != null || base.all { it.loadFailed }) -> ErrorState(
                    title = KitCopy.couldNotLoad(ResearchCopy.COMPARE_NAMES_FAILED),
                    cause = state.error ?: state.errors.values.first(),
                    onRetry = onRetry,
                )
                model != null -> {
                    CompareSortBar(
                        metric = sorted,
                        highFirst = highFirst,
                        options = sortable,
                        onSort = { sortMetric = it },
                        onFlip = { highFirst = !highFirst },
                    )
                    Spacer(Modifier.height(ThesisSpace.s))
                    FittedCompareTable(
                        model = model,
                        columnNames = columns.map { it.ticker },
                        deltaName = ResearchCopy.THE_MEDIAN,
                        onHeaderClick = { c ->
                            if (columns[c].loadFailed) onRetry() else sortMetric = nextSort
                        },
                        onCellClick = { r, c ->
                            val metric = shownMetrics(columns, rows)[r]
                            pickedRow = metric
                            val col = columns[c]
                            // A name without figures has nothing to source.
                            if (col.hasReport || col.figures != null) {
                                source = compareNamesSource(col, metric, disciplines[col.ticker], { runCatching { uri.openUri(it) } }, onOpenReport)
                            }
                        },
                    )
                    Spacer(Modifier.height(ThesisSpace.s))
                    Text(ResearchCopy.MEDIAN_MEANS, style = ThesisType.caption, color = p.muted)
                    if (model.rows.any { Fmt.NOT_DISCLOSED in it.values }) {
                        Text(ResearchCopy.NOT_REPORTED_MEANS, style = ThesisType.caption, color = p.muted)
                    }
                    if (leftOut.isNotEmpty()) {
                        Spacer(Modifier.height(ThesisSpace.s))
                        Text(ResearchCopy.namesLeftOut(leftOut, CompareTableModel.MAX_COLUMNS), style = ThesisType.caption, color = p.muted)
                    }
                    // A column header sorts (5.26), so each ticker opens its Name from here (5.25).
                    if (onOpenName != null) {
                        NameLinks(columns, onOpenName)
                    }
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m, Alignment.End),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TextAction(
                            if (showChart) ResearchCopy.HIDE_CHART else ResearchCopy.SHOW_CHART,
                            onClick = { showChart = !showChart },
                        )
                    }
                    // The chart sits with the table it charts; the Deep Dive rows come after both.
                    if (showChart) {
                        Spacer(Modifier.height(ThesisSpace.m))
                        RevenueChart(state, columns, chartMode, onMode = { chartMode = it })
                    }
                    // Names whose report did not load: one line with Try again (principle 11).
                    val failed = columns.filter { it.loadFailed }
                    if (failed.isNotEmpty()) {
                        Spacer(Modifier.height(if (showChart) ThesisSpace.sectionGapData else ThesisSpace.m))
                        InlineBanner(
                            text = ResearchCopy.columnsLoadFailed(failed.map { it.ticker }),
                            tone = BannerTone.Attention,
                            actionLabel = KitCopy.TRY_AGAIN,
                            onAction = onRetry,
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        )
                    }
                    // A Deep Dive is offered only for a company that has none (compareNamesReportId found no report).
                    val missing = columns.filter { !it.hasReport && !it.loadFailed }
                    if (missing.isNotEmpty()) {
                        Spacer(Modifier.height(if (showChart) ThesisSpace.sectionGapData else ThesisSpace.m))
                        RowGroup {
                            missing.forEach { c ->
                                row(LeadingRowDividerInset) {
                                    ActionRow(
                                        icon = ThesisIcons.DeepDive,
                                        title = ResearchCopy.buildReportFor(c.ticker),
                                        caption = ResearchCopy.NO_REPORT_CAPTION,
                                        onClick = { onBuildReport(c.ticker) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    source?.let { info -> SourceSheet(info = info.closingOnOpen { source = null }, onDismissRequest = { source = null }) }
}

/** "Open a company" and one link per compared ticker, in the table's column order. */
@Composable
private fun NameLinks(columns: List<CompareNameColumn>, onOpenName: (String) -> Unit) =
    TickerLinkLine(columns.map { it.ticker to (it.company ?: it.ticker) }, onOpenName)

/**
 * "Open a company" and one ticker link per name ([tickers]: ticker to the name TalkBack hears, "Open Apple"): the one
 * line that opens Name for names a screen lists elsewhere (Compare names' table, Scenario Stress's bars).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TickerLinkLine(tickers: List<Pair<String, String>>, onOpenName: (String) -> Unit) {
    val p = LocalThesisPalette.current
    // One flow: the caption leads the first line and the links wrap under it from the start edge, so a long list
    // reads as a sentence, never as a caption centred beside a block of links.
    FlowRow(
        Modifier.fillMaxWidth().padding(top = ThesisSpace.xs),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
    ) {
        Text(
            ResearchCopy.OPEN_A_NAME,
            style = ThesisType.caption,
            color = p.muted,
            modifier = Modifier.align(Alignment.CenterVertically),
        )
        tickers.forEach { (ticker, spoken) ->
            TextAction(
                ticker,
                onClick = { onOpenName(ticker) },
                modifier = Modifier.semantics { contentDescription = ResearchCopy.openNameDescription(spoken) },
            )
        }
    }
}

/** "Show chart" (5.26): sales indexed to the first common fiscal year, or side by side on a shared scale. */
@Composable
private fun RevenueChart(state: CompareNamesState, columns: List<CompareNameColumn>, mode: Int, onMode: (Int) -> Unit) {
    val revenue = remember(state, columns) { revenueSeries(state, columns) }
    val labels = revenue.labels
    val series = revenue.series
    // Amounts in different currencies do not share a scale; growth from the same starting point does.
    val currency = commonCurrency(columns)
    val shown = if (currency == null) 0 else mode
    ChartCard(
        title = ResearchCopy.chartTitle(revenue.leader, revenue.baseYear),
        subtitle = if (shown == 0) ResearchCopy.CHART_INDEXED_SUB else ResearchCopy.CHART_SIDE_SUB,
        source = ResearchCopy.CHART_SOURCE,
        legend = if (shown == 0) legendFor(series) else emptyList(),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
            if (currency != null) {
                SegmentedControl(
                    options = listOf(ResearchCopy.CHART_INDEXED, ResearchCopy.CHART_SIDE_BY_SIDE),
                    selectedIndex = mode,
                    onSelect = onMode,
                )
            }
            if (shown == 0) {
                LineChart(
                    data = LineChartData(series = series, xLabels = labels, indexed = true),
                    valueFormat = { Fmt.number(it, 0) },
                    dataKey = columns.map { it.ticker },
                )
            } else {
                SmallMultiples(
                    items = series.map { s -> SmallMultiple(title = s.name, values = s.values, xLabels = labels) },
                    valueFormat = { Fmt.money(it, currency ?: "USD") },
                    // The zero gridline reads "$0" beside "$200B", not "$0.00".
                    tickFormat = { if (it == 0.0) ResearchCopy.ZERO_DOLLARS else Fmt.money(it, currency ?: "USD") },
                    dataKey = columns.map { it.ticker },
                )
            }
        }
    }
}
