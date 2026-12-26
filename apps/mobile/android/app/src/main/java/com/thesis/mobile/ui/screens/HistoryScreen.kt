package com.thesis.mobile.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.ChipRow
import com.thesis.mobile.ui.components.DayHeader
import com.thesis.mobile.ui.components.EmptyState
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.RowPosition
import com.thesis.mobile.ui.components.RunBar
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SheetActionRow
import com.thesis.mobile.ui.components.SkeletonRow
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.ThesisRefreshBox
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.components.ThesisTextField
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.components.rowGroupSegment
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.platform.ThesisBackHandler
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** History's filter chips (5.18 item 2). The Pulse is not listed in History (phone test RS-02), so it has no chip. */
enum class HistoryFilter { All, DeepDives, WithNotes }

/** The part of a year a Deep Dive reads: the whole year ([quarter] null) or one quarter. */
@Immutable
internal data class YearPart(val quarter: Int?) {
    val label: String get() = quarter?.let(ResearchCopy::quarter) ?: ResearchCopy.FULL_YEAR
}

/** One day of History: its header label and its items, newest first. */
@Immutable
internal data class HistoryDay(val date: LocalDate?, val items: List<ReportHistoryItem>)

/** Skeleton rows while History loads for the first time. */
private const val SKELETON_ROWS = 6

/** Reports picked in compare mode. */
private const val COMPARE_PICKS = 2

/**
 * All Deep Dives (DESIGN-DIRECTION 5.18, "History" in the code): every Deep Dive you have opened (your job history), one row per filing, grouped by
 * the day you last opened it under sticky day headers, with filters (All, With notes) and a local ticker
 * filter. Rows open the report (they capture their bounds for the container transform). Pulse briefs are not listed.
 *
 * Compare mode (the top bar's `compare_arrows`): pick two Deep Dives of one company from like-for-like filings
 * (10-K with 10-K, or the same fiscal quarter); every other row is disabled and says why; the RunBar opens Compare
 * reports with the older report first.
 *
 * The screen draws its own top bar (on the page bitmap at 92%, so no seam through the glow; PR-2 review item), so
 * the shell gives it none (`ShellTopBar.None`, as today). New parameters have defaults; WP-INT wires them
 * (HANDOFF-E): [loaded] (`reportHistoryLoaded`), [refreshing] (`isHistoryLoading`), [error], [onRefresh],
 * [companyNames] and [filingPeriods] (cached report summaries), [notedReportIds] (notes cache),
 * [onCompareReports] (push `CompareReports(older, newer)`), [onReportBounds] (container transform), [openedAtMs] and
 * [continueReading] (this device's opens, as Research reads them; phone test RS-01).
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun HistoryScreen(
    historyItems: List<ReportHistoryItem>,
    onBack: () -> Unit,
    onOpenReport: (ReportHistoryItem) -> Unit,
    padding: PaddingValues = PaddingValues(),
    loaded: Boolean = true,
    refreshing: Boolean = false,
    error: String? = null,
    onRefresh: () -> Unit = {},
    companyNames: Map<String, String> = emptyMap(),
    filingPeriods: Map<String, String> = emptyMap(),
    notedReportIds: Set<String> = emptySet(),
    onCompareReports: ((olderReportId: String, newerReportId: String) -> Unit)? = null,
    onReportBounds: ((ReportHistoryItem, Rect) -> Unit)? = null,
    initialFilter: HistoryFilter = HistoryFilter.All,
    initialQuery: String = "",
    initialYear: Int? = null,
    /** 0 for the full year, 1 to 4 for a quarter, null for any. */
    initialQuarter: Int? = null,
    initialCompareMode: Boolean = false,
    initialPicked: List<String> = emptyList(),
    clock: Clock = Clock.systemDefaultZone(),
    /** Opens a ticker's Name page (5.25), from a Deep Dive row's long-press sheet; the row tap opens the report. */
    onOpenName: ((ticker: String) -> Unit)? = null,
    openedAtMs: Map<String, Long> = emptyMap(),
    continueReading: LastViewedReport? = null,
) {
    val fmt = LocalFmt.current
    val listState = rememberLazyListState()
    val collapsed by rememberTopBarCollapsed(listState)
    var filter by rememberSaveable { mutableStateOf(initialFilter) }
    var query by rememberSaveable { mutableStateOf(initialQuery) }
    var year by rememberSaveable { mutableStateOf(initialYear) }
    // Saved as a number: 0 is the full year, 1 to 4 a quarter.
    var partKey by rememberSaveable { mutableStateOf(initialQuarter) }
    var compareMode by rememberSaveable { mutableStateOf(initialCompareMode) }
    // The picks survive a rotation with compare mode itself (report ids only).
    var picked by rememberSaveable { mutableStateOf(initialPicked) }
    // The report whose context sheet is open (a long press on a Deep Dive row), by id so it survives a rotation.
    var contextFor by rememberSaveable { mutableStateOf<String?>(null) }

    // Times are the last open on this device, else the build (phone test RS-01), as in Research.
    val copyOpenedAt = remember(openedAtMs, continueReading) { { item: ReportHistoryItem -> openedAtOf(item, openedAtMs, continueReading) } }
    // One row per filing: copies of a stored report are not listed twice (phone test RS-07).
    val rows = remember(historyItems, filingPeriods, notedReportIds, copyOpenedAt) {
        historyRows(historyItems, filingPeriods, notedReportIds, copyOpenedAt)
    }
    // A row's time is the last open of any copy of its filing, so opening a newer copy moves the kept row.
    val openedAt = remember(historyItems, filingPeriods, copyOpenedAt) { filingOpenedAt(historyItems, filingPeriods, copyOpenedAt) }
    val years = remember(rows, filingPeriods) { historyYears(rows, filingPeriods) }
    val parts = remember(rows, filingPeriods) { historyParts(rows, filingPeriods) }
    // A choice whose chip is gone (the list changed) no longer filters.
    val chosenYear = year?.takeIf { it in years }
    val chosenPart = partKey?.let { YearPart(it.takeIf { q -> q > 0 }) }?.takeIf { it in parts }
    val visible = remember(rows, filter, query, chosenYear, chosenPart, filingPeriods, notedReportIds, companyNames, openedAt) {
        filterHistory(ofPeriod(rows, filingPeriods, chosenYear, chosenPart), filter, query, notedReportIds, companyNames, openedAt)
    }
    val showAll = {
        filter = HistoryFilter.All
        query = ""
        year = null
        partKey = null
    }
    val days = remember(visible, clock, openedAt) { historyDays(visible, clock.zone, openedAt) }
    val today = remember(clock) { LocalDate.now(clock) }
    val byId = remember(historyItems) { historyItems.associateBy { it.reportId } }
    val picks = picked.mapNotNull { byId[it] }
    // Compare mode only when a pair can run: not while loading, empty or failed, nor with no like-for-like pair.
    val hasPair = remember(rows, filingPeriods) { hasComparablePair(rows, filingPeriods) }
    val canCompare = onCompareReports != null && loaded && hasPair
    val leaveCompare = {
        compareMode = false
        picked = emptyList()
    }
    // System back leaves compare mode first (R1), like the bar's back arrow and Cancel.
    ThesisBackHandler(enabled = compareMode, onBack = leaveCompare)

    ResearchBarPage(
        title = ResearchCopy.HISTORY_TITLE,
        onBack = { if (compareMode) leaveCompare() else onBack() },
        padding = padding,
        collapsed = collapsed,
        actions = {
            if (compareMode) {
                TextAction(ResearchCopy.COMPARE_CANCEL, onClick = leaveCompare, modifier = Modifier.padding(end = ThesisSpace.s))
            } else if (canCompare) {
                ThesisIconButton(
                    ThesisIcons.Compare,
                    contentDescription = ResearchCopy.COMPARE_ACTION,
                    onClick = {
                        // The chips and the field hide in compare mode, so no hidden filter may narrow the picks.
                        showAll()
                        compareMode = true
                    },
                )
            }
        },
        bottomBar = if (compareMode) {
            {
                val pair = orderedPair(picks, filingPeriods)
                RunBar(
                    label = if (pair != null) {
                        ResearchCopy.compareRun(
                            pair.first.ticker.orEmpty().uppercase(),
                            periodDisplay(filingPeriods[pair.first.reportId]).orEmpty(),
                            periodDisplay(filingPeriods[pair.second.reportId]).orEmpty(),
                        )
                    } else {
                        ResearchCopy.COMPARE_PICK_TWO
                    },
                    caption = ResearchCopy.COMPARE_PICK_ONE_MORE.takeIf { picks.size == 1 },
                    enabled = pair != null,
                    commit = false,
                    onClick = {
                        if (pair != null) {
                            onCompareReports?.invoke(pair.first.reportId, pair.second.reportId)
                            compareMode = false
                            picked = emptyList()
                        }
                    },
                )
            }
        } else {
            null
        },
    ) { inner ->
        ThesisRefreshBox(
            refreshing = refreshing,
            onRefresh = onRefresh,
            enabled = loaded && !compareMode,
            modifier = Modifier.padding(top = inner.calculateTopPadding()),
        ) {
            // Padded below the bar instead of scrolling under it, so the sticky day headers stick under the bar.
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().researchWidth(data = true),
                contentPadding = PaddingValues(
                    top = ThesisSpace.headerTop,
                    bottom = inner.calculateBottomPadding(),
                ),
            ) {
                item(key = "header", contentType = "header") {
                    ScreenHeader(
                        title = ResearchCopy.HISTORY_TITLE,
                        deck = ResearchCopy.HISTORY_DECK,
                        meta = if (loaded && rows.isNotEmpty()) {
                            ResearchCopy.historyMeta(
                                rows.count { it.type == TYPE_DEEP_DIVE },
                                rows.count { it.type != TYPE_DEEP_DIVE },
                                rows.mapNotNull(openedAt).maxOrNull()?.let(fmt::relative),
                            )
                        } else {
                            null
                        },
                        refreshing = refreshing && loaded,
                        modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                    )
                }
                item(key = "controls", contentType = "controls") {
                    Spacer(Modifier.height(ThesisSpace.headerToSection))
                    if (compareMode) {
                        InlineBanner(
                            text = ResearchCopy.COMPARE_BANNER,
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                    } else if (loaded && rows.isNotEmpty()) {
                        ThesisTextField(
                            value = query,
                            onValueChange = { query = it },
                            label = ResearchCopy.FILTER_FIELD,
                            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
                            trailing = {
                                Icon(
                                    ThesisIcons.Search,
                                    contentDescription = null,
                                    modifier = Modifier.size(ThesisSpace.iconM),
                                    tint = LocalThesisPalette.current.ink2,
                                )
                            },
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                        Spacer(Modifier.height(ThesisSpace.s))
                        HistoryFilters(
                            items = rows,
                            noted = notedReportIds,
                            selected = filter,
                            onSelect = { filter = it },
                        )
                        // A choice of one is no choice: each row shows once there are two years, or two parts of a year.
                        if (years.size > 1) {
                            PeriodChips(ResearchCopy.FILTER_YEAR, years, chosenYear, { it.toString() }) { year = it }
                        }
                        if (parts.size > 1) {
                            PeriodChips(ResearchCopy.FILTER_PERIOD, parts, chosenPart, YearPart::label) { partKey = it?.let { part -> part.quarter ?: 0 } }
                        }
                    }
                    if (error != null && historyItems.isNotEmpty()) {
                        Spacer(Modifier.height(ThesisSpace.m))
                        InlineBanner(
                            text = ResearchCopy.HISTORY_REFRESH_FAILED,
                            tone = BannerTone.Attention,
                            actionLabel = KitCopy.TRY_AGAIN,
                            onAction = onRefresh,
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                    }
                    Spacer(Modifier.height(ThesisSpace.sectionGapData))
                }
                when {
                    !loaded -> items(SKELETON_ROWS, contentType = { "skeleton" }) { i ->
                        SkeletonRow(
                            Modifier
                                .padding(horizontal = ThesisSpace.gutter)
                                .rowGroupSegment(RowPosition.of(i, SKELETON_ROWS), LeadingRowDividerInset),
                        )
                    }
                    historyItems.isEmpty() && error != null -> item(key = "error") {
                        ErrorState(
                            title = KitCopy.couldNotLoad(ResearchCopy.HISTORY_LOAD_SUBJECT),
                            cause = error,
                            onRetry = onRefresh,
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                    }
                    historyItems.isEmpty() -> item(key = "empty") {
                        EmptyState(
                            sentence = ResearchCopy.HISTORY_EMPTY,
                            how = ResearchCopy.HISTORY_EMPTY_HOW,
                            icon = ThesisIcons.History,
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                    }
                    days.isEmpty() -> item(key = "no-match") {
                        EmptyState(
                            // The sentence follows the filter that left no rows (phone test RS-02).
                            sentence = when {
                                query.isNotBlank() -> ResearchCopy.historyNoMatch(query.trim())
                                chosenYear != null || chosenPart != null -> ResearchCopy.HISTORY_NO_PERIOD
                                filter == HistoryFilter.WithNotes -> ResearchCopy.HISTORY_NO_NOTES
                                else -> ResearchCopy.HISTORY_EMPTY
                            },
                            actionLabel = ResearchCopy.CLEAR_FILTERS,
                            onAction = showAll,
                            modifier = Modifier.padding(horizontal = ThesisSpace.gutter),
                        )
                    }
                    else -> days.forEach { day ->
                        val label = dayLabel(day.date, today, fmt)
                        stickyHeader(key = "day-${day.date}", contentType = "day") { DayHeader(label) }
                        item(key = "gap-${day.date}", contentType = "gap") { Spacer(Modifier.height(ThesisSpace.s)) }
                        val seen = HashMap<String, Int>()
                        day.items.forEachIndexed { i, item ->
                            // Keyed by report and day, not by position, so keys hold when a new item lands on top;
                            // the occurrence count only matters if the payload ever repeats an id within a day.
                            val n = seen.merge(item.reportId, 1, Int::plus)!! - 1
                            item(key = "row-${item.reportId}-${day.date}-$n", contentType = "row") {
                                val instant = openedAt(item)
                                HistoryItemRow(
                                    item = item,
                                    company = item.ticker?.let { companyNames[it.uppercase()] },
                                    period = filingPeriods[item.reportId],
                                    hasNote = item.reportId in notedReportIds,
                                    trailing = instant?.let(fmt::time),
                                    onOpen = { onOpenReport(item) },
                                    onBounds = onReportBounds?.let { cb -> { r: Rect -> cb(item, r) } },
                                    onLongClick = if (!compareMode && onOpenName != null && item.type == TYPE_DEEP_DIVE && !item.ticker.isNullOrBlank()) {
                                        { contextFor = item.reportId }
                                    } else {
                                        null
                                    },
                                    selection = if (compareMode) {
                                        RowSelection(
                                            checked = item.reportId in picked,
                                            disabledReason = historyPickBlock(item, picks, filingPeriods),
                                            onToggle = { on ->
                                                if (on && picked.size < COMPARE_PICKS && item.reportId !in picked) picked = picked + item.reportId
                                                if (!on) picked = picked - item.reportId
                                            },
                                        )
                                    } else {
                                        null
                                    },
                                    modifier = Modifier
                                        .padding(horizontal = ThesisSpace.gutter)
                                        .rowGroupSegment(RowPosition.of(i, day.items.size), LeadingRowDividerInset),
                                )
                            }
                        }
                        item(key = "end-${day.date}", contentType = "gap") { Spacer(Modifier.height(ThesisSpace.sectionGapData)) }
                    }
                }
            }
        }
    }

    // The sheet shows only while its report is listed and compare mode is off; otherwise it closes after
    // composition, never by a state write during it.
    val contextItem = contextFor?.let { byId[it] }?.takeIf { !compareMode }
    LaunchedEffect(contextFor, contextItem == null) {
        if (contextFor != null && contextItem == null) contextFor = null
    }
    if (contextItem != null && onOpenName != null) {
        HistoryContextSheet(
            item = contextItem,
            company = contextItem.ticker?.let { companyNames[it.uppercase()] },
            onDismiss = { contextFor = null },
            onOpenReport = { onOpenReport(contextItem) },
            onOpenName = onOpenName,
        )
    }
}

/**
 * A Deep Dive row's context sheet: the ticker and company as the title, "Open the Deep Dive" and "Open AAPL" (5.25: every
 * visible ticker opens Name). Shown only while the row exists.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HistoryContextSheet(
    item: ReportHistoryItem,
    company: String?,
    onDismiss: () -> Unit,
    onOpenReport: () -> Unit,
    onOpenName: (String) -> Unit,
) {
    val ticker = item.ticker?.trim()?.uppercase().orEmpty()
    ThesisSheet(onDismissRequest = onDismiss, title = company?.let { "$ticker · $it" } ?: ticker) {
        SheetActionRow(ThesisIcons.Small.DeepDive, ResearchCopy.OPEN_REPORT, {
            onDismiss()
            onOpenReport()
        })
        SheetActionRow(ThesisIcons.Names, ResearchCopy.openName(ticker), {
            onDismiss()
            onOpenName(ticker)
        })
    }
}

/** The filter chips (this list holds Deep Dives only, so [HistoryFilter.DeepDives] would repeat All) with their counts, scrolling at 360 dp (ChipRow). */
@Composable
private fun HistoryFilters(
    items: List<ReportHistoryItem>,
    noted: Set<String>,
    selected: HistoryFilter,
    onSelect: (HistoryFilter) -> Unit,
) {
    val counts = remember(items, noted) { HistoryFilter.entries.associateWith { f -> filterHistory(items, f, "", noted, emptyMap()).size } }
    ChipRow {
        HistoryFilter.entries.filter { it != HistoryFilter.DeepDives }.forEach { f ->
            item(key = f.name) {
                ThesisChip(
                    label = filterLabel(f),
                    selected = f == selected,
                    count = counts[f],
                    onClick = { onSelect(f) },
                )
            }
        }
    }
}

/** One row of choices, "Year: 2026, 2025"; a second tap on the chosen one lets it go. */
@Composable
private fun <T : Any> PeriodChips(name: String, options: List<T>, chosen: T?, label: (T) -> String, onChoose: (T?) -> Unit) {
    Spacer(Modifier.height(ThesisSpace.s))
    ChipRow(Modifier.semantics { contentDescription = name }) {
        items(options, key = label) { option ->
            ThesisChip(
                label = label(option),
                selected = option == chosen,
                onClick = { onChoose(option.takeIf { it != chosen }) },
            )
        }
    }
}

/** The years [items] read, the latest first. */
internal fun historyYears(items: List<ReportHistoryItem>, periods: Map<String, String>): List<Int> =
    items.mapNotNull { filingKeyOf(periods[it.reportId])?.fiscalYear }.distinct().sortedDescending()

/** The parts of a year [items] read: the full year, then the quarters in order. */
internal fun historyParts(items: List<ReportHistoryItem>, periods: Map<String, String>): List<YearPart> =
    items.mapNotNull { filingKeyOf(periods[it.reportId]) }.map { YearPart(it.quarter) }.distinct().sortedBy { it.quarter ?: 0 }

/** The [items] on [year] and [part]; null takes any. One whose period is not known passes only without a choice. */
internal fun ofPeriod(items: List<ReportHistoryItem>, periods: Map<String, String>, year: Int?, part: YearPart?): List<ReportHistoryItem> {
    if (year == null && part == null) return items
    return items.filter { item ->
        val key = filingKeyOf(periods[item.reportId]) ?: return@filter false
        (year == null || key.fiscalYear == year) && (part == null || key.quarter == part.quarter)
    }
}

private fun filterLabel(f: HistoryFilter): String = when (f) {
    HistoryFilter.All -> ResearchCopy.FILTER_ALL
    HistoryFilter.DeepDives -> ResearchCopy.FILTER_DEEP_DIVES
    HistoryFilter.WithNotes -> ResearchCopy.FILTER_NOTES
}

/** "Today", "Yesterday", "Mon 17 Nov", "24 Nov 2024" (the DayHeader caps it). */
internal fun dayLabel(date: LocalDate?, today: LocalDate, fmt: Fmt): String = when (date) {
    null -> ResearchCopy.HISTORY_NO_DATE
    today -> ResearchCopy.TODAY
    today.minusDays(1) -> ResearchCopy.YESTERDAY
    else -> fmt.marketDate(date)
}

/**
 * The items [filter] and [query] keep, newest [openedAt] first. [query] matches the ticker or the company name (case
 * insensitive); an issue of Morning markets matches its own name.
 */
internal fun filterHistory(
    items: List<ReportHistoryItem>,
    filter: HistoryFilter,
    query: String,
    noted: Set<String>,
    companyNames: Map<String, String>,
    openedAt: (ReportHistoryItem) -> Instant? = ::builtAt,
): List<ReportHistoryItem> {
    val q = query.trim()
    return items
        .filter { item ->
            when (filter) {
                HistoryFilter.All -> true
                HistoryFilter.DeepDives -> item.type == TYPE_DEEP_DIVE
                HistoryFilter.WithNotes -> item.reportId in noted
            }
        }
        .filter { item ->
            q.isEmpty() ||
                item.ticker?.contains(q, ignoreCase = true) == true ||
                item.ticker?.let { companyNames[it.uppercase()] }?.contains(q, ignoreCase = true) == true ||
                (item.type != TYPE_DEEP_DIVE && ResearchCopy.PULSE.contains(q, ignoreCase = true))
        }
        .sortedWith(newestOpenedFirst(openedAt))
}

/** Groups [items] (newest first) by the day of [openedAt] in [zone]; unreadable dates go last under one group. */
internal fun historyDays(
    items: List<ReportHistoryItem>,
    zone: ZoneId,
    openedAt: (ReportHistoryItem) -> Instant? = ::builtAt,
): List<HistoryDay> =
    items
        .groupBy { item -> openedAt(item)?.atZone(zone)?.toLocalDate() }
        .map { (date, list) -> HistoryDay(date, list.sortedWith(newestOpenedFirst(openedAt))) }
        .sortedWith(compareByDescending<HistoryDay> { it.date != null }.thenByDescending { it.date })

private fun newestOpenedFirst(openedAt: (ReportHistoryItem) -> Instant?): Comparator<ReportHistoryItem> =
    compareByDescending<ReportHistoryItem> { openedAt(it) ?: Instant.MIN }.thenByDescending { it.createdAt }

/**
 * History's rows: one Deep Dive per company and filing period (phone test RS-07). Reusing a stored report writes a
 * copy with its own id and build time, so the same filing came back as two rows that could not be compared. The
 * copy kept is the one with a note, else the newest opened, else the newest built. Pulse rows, and Deep Dives whose
 * ticker or period is not known yet, stay as they are. The row's time comes from [filingOpenedAt].
 */
internal fun historyRows(
    items: List<ReportHistoryItem>,
    periods: Map<String, String>,
    noted: Set<String>,
    openedAt: (ReportHistoryItem) -> Instant? = ::builtAt,
): List<ReportHistoryItem> {
    // Pulse is not part of History (owner decision B1, phone test RS-02): only Deep Dives are listed.
    val (filings, rest) = items.filter { it.type == TYPE_DEEP_DIVE }.partition { filingOf(it, periods) != null }
    val kept = filings
        .groupBy { filingOf(it, periods) }
        .values
        .map { copies -> copies.maxWith(compareBy<ReportHistoryItem>({ it.reportId in noted }, { openedAt(it) ?: Instant.MIN }, { it.createdAt })) }
    return rest + kept
}

/**
 * [openedAt] for History's rows: a Deep Dive takes the newest [openedAt] of all copies of its filing, so the row
 * [historyRows] keeps (for example the noted copy) moves when a newer copy is opened (phone tests RS-01, RS-07).
 */
internal fun filingOpenedAt(
    items: List<ReportHistoryItem>,
    periods: Map<String, String>,
    openedAt: (ReportHistoryItem) -> Instant? = ::builtAt,
): (ReportHistoryItem) -> Instant? {
    val newest = items.filter { filingOf(it, periods) != null }
        .groupBy { filingOf(it, periods) }
        .mapValues { (_, copies) -> copies.mapNotNull(openedAt).maxOrNull() }
    return { item -> filingOf(item, periods)?.let { newest[it] } ?: openedAt(item) }
}

/** The company and filing period [historyRows] groups a Deep Dive by, or null when either is not known yet. */
private fun filingOf(item: ReportHistoryItem, periods: Map<String, String>): Pair<String, FilingKey>? {
    val ticker = item.ticker?.trim()?.uppercase()?.ifBlank { null } ?: return null
    if (item.type != TYPE_DEEP_DIVE) return null
    return filingKeyOf(periods[item.reportId])?.let { ticker to it }
}

/** True when [items] hold two Deep Dives that Compare reports can run on ([orderedPair] accepts them). */
internal fun hasComparablePair(items: List<ReportHistoryItem>, periods: Map<String, String>): Boolean {
    val dives = items.filter { it.type == TYPE_DEEP_DIVE }
    return dives.indices.any { i -> (i + 1 until dives.size).any { j -> orderedPair(listOf(dives[i], dives[j]), periods) != null } }
}

/**
 * Why [item] cannot be picked next in compare mode, or null when it can (5.18 item 4): only Deep Dives, at most
 * two, one company, like-for-like filings (10-K with 10-K, or the same fiscal quarter), never the same period
 * twice. A picked row can always be unpicked.
 *
 * [periods] is report id to the report's period. Until WP-INT passes the period of the filing each report read
 * (HANDOFF-E), it is the latest annual row a report holds, so a report on a 10-Q reads as annual here; Compare
 * reports reads each report's own filing and refuses a pair that is not like for like, saying why. The captions
 * therefore speak of the period, never of "the same filing".
 */
internal fun historyPickBlock(
    item: ReportHistoryItem,
    picked: List<ReportHistoryItem>,
    periods: Map<String, String>,
): String? {
    if (item.type != TYPE_DEEP_DIVE) return ResearchCopy.WHY_PULSE
    if (picked.any { it.reportId == item.reportId }) return null
    if (picked.size >= COMPARE_PICKS) return ResearchCopy.WHY_TWO_PICKED
    val key = filingKeyOf(periods[item.reportId]) ?: return ResearchCopy.WHY_UNKNOWN_FILING
    val first = picked.firstOrNull() ?: return null
    if (!first.ticker.equals(item.ticker, ignoreCase = true)) return ResearchCopy.WHY_OTHER_COMPANY
    val firstKey = filingKeyOf(periods[first.reportId]) ?: return ResearchCopy.WHY_UNKNOWN_FILING
    return when {
        !likeForLike(firstKey, key) -> ResearchCopy.WHY_NOT_LIKE
        firstKey == key -> ResearchCopy.whySamePeriod(key.annual)
        else -> null
    }
}

/** The two picks as (older, newer) by fiscal period, or null until two comparable reports are picked. */
internal fun orderedPair(
    picks: List<ReportHistoryItem>,
    periods: Map<String, String>,
): Pair<ReportHistoryItem, ReportHistoryItem>? {
    if (picks.size != COMPARE_PICKS) return null
    val (a, b) = picks
    val ka = filingKeyOf(periods[a.reportId]) ?: return null
    val kb = filingKeyOf(periods[b.reportId]) ?: return null
    if (!a.ticker.equals(b.ticker, ignoreCase = true) || !likeForLike(ka, kb) || ka == kb) return null
    return if (ka.fiscalYear <= kb.fiscalYear) a to b else b to a
}
