package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import com.thesis.mobile.model.CompareChoice
import com.thesis.mobile.model.ComparePeriods
import com.thesis.mobile.model.ComparePick
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.ui.components.CheckRow
import com.thesis.mobile.ui.components.CheckRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.RunBar
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** What the setup page is for. The names are part of a saved destination: never rename one. */
enum class ResearchSetupFor(val key: String) {
    Compare("compare"),
    Stress("stress");

    companion object {
        fun of(key: String): ResearchSetupFor = entries.firstOrNull { it.key == key } ?: Compare
    }
}

private val TickerListSaver = listSaver<List<String>, String>({ it }, { it })

private val ChoiceSaver = listSaver<CompareChoice, List<String>>(
    { c -> listOf(listOf(c.quarterly.toString()), c.picks.map { it.key }, c.others.map { it.key }) },
    { (kind, picks, others) ->
        CompareChoice(kind.first().toBoolean(), picks.mapNotNull(ComparePick::parse), others.mapNotNull(ComparePick::parse))
    },
)

/**
 * The page that picks companies (and, for Compare, the numbers) for a Research tool: the companies with a Deep Dive
 * first, then the followed names; any other US company can be typed in. For Compare it also picks years or quarters: a
 * ticked company shows its period, and a tap on that opens the others. Nothing changes until the bottom button is tapped,
 * so Back leaves the tool as it was.
 */
@Composable
fun ResearchSetupScreen(
    use: ResearchSetupFor,
    settings: ResearchSettings,
    /** What is ticked when the page opens: tickers, for Compare with a period ([ComparePick.key]). */
    initial: List<String>,
    history: List<ReportHistoryItem>,
    watchlist: List<String>,
    companyNames: Map<String, String>,
    filingPeriods: Map<String, String>,
    search: TickerSearch,
    onDone: (tickers: List<String>, rows: List<NameMetric>) -> Unit,
    onBack: () -> Unit,
    padding: PaddingValues = PaddingValues(),
    /** What each ticked company can be compared on, by ticker; [onNeedPeriods] asks for the ones that are not there. */
    periods: Map<String, ComparePeriods> = emptyMap(),
    onNeedPeriods: (tickers: List<String>) -> Unit = {},
    initialOpen: String? = null,
) {
    val p = LocalThesisPalette.current
    val compare = use == ResearchSetupFor.Compare
    val max = if (compare) ResearchSettings.COMPARE_MAX else ResearchSettings.STRESS_MAX
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    var choice by rememberSaveable(stateSaver = ChoiceSaver) { mutableStateOf(CompareChoice.start(initial, max)) }
    val picked = choice.tickers
    // The company whose periods are open to pick from.
    var open by rememberSaveable { mutableStateOf(initialOpen) }
    var added by rememberSaveable(stateSaver = TickerListSaver) { mutableStateOf(picked) }
    // The names of companies just added: the app knows no name for one it has never shown.
    val addedNames = remember { mutableStateMapOf<String, String>() }
    var rowNames by rememberSaveable(stateSaver = TickerListSaver) {
        mutableStateOf(NameMetric.of(settings.compareRows).map { it.name })
    }
    // The value checks belong to a yearly Deep Dive; the choice is kept for when the person goes back to years.
    val metrics = if (choice.quarterly) NameMetric.entries - NameMetric.Discipline else NameMetric.entries
    val rows = metrics.filter { it.name in rowNames }
    val options = remember(history, watchlist, added, companyNames, filingPeriods) {
        companyOptions(history, watchlist, added, companyNames, filingPeriods)
    }
    val full = choice.picks.size >= max
    val enough = choice.picks.size >= if (compare) 2 else 1
    if (compare) LaunchedEffect(picked) { onNeedPeriods(picked) }

    ResearchBarPage(
        title = if (compare) ResearchSetupCopy.COMPARE_TITLE else ResearchSetupCopy.STRESS_TITLE,
        onBack = onBack,
        padding = padding,
        collapsed = collapsed,
        bottomBar = {
            RunBar(
                label = if (compare) ResearchSetupCopy.compare(choice.picks.size, picked.size, choice.quarterly) else ResearchSetupCopy.use(picked.size),
                onClick = { onDone(choice.picks.map { it.key }, NameMetric.entries.filter { it.name in rowNames }) },
                caption = when {
                    !enough && !compare -> ResearchSetupCopy.PICK_ONE
                    !enough -> if (picked.isEmpty()) ResearchSetupCopy.PICK_TWO else ResearchSetupCopy.pickMore(choice.quarterly)
                    compare && rows.isEmpty() -> ResearchSetupCopy.PICK_A_NUMBER
                    else -> null
                },
                enabled = enough && (!compare || rows.isNotEmpty()),
                commit = false,
            )
        },
    ) { inner ->
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .researchWidth(data = false)
                .padding(top = inner.calculateTopPadding() + ThesisSpace.headerTop, bottom = inner.calculateBottomPadding())
                .padding(horizontal = ThesisSpace.gutter),
        ) {
            ScreenHeader(
                title = if (compare) ResearchSetupCopy.COMPARE_TITLE else ResearchSetupCopy.STRESS_TITLE,
                deck = if (compare) ResearchSetupCopy.COMPARE_DECK else ResearchSetupCopy.STRESS_DECK,
            )
            Spacer(Modifier.height(ThesisSpace.headerToSection))
            if (compare) {
                SegmentedControl(
                    options = if (LocalDensity.current.fontScale >= LARGE_FONT_SCALE) {
                        listOf(ResearchSetupCopy.YEAR, ResearchSetupCopy.QUARTER)
                    } else {
                        listOf(ResearchSetupCopy.BY_YEAR, ResearchSetupCopy.BY_QUARTER)
                    },
                    selectedIndex = if (choice.quarterly) 1 else 0,
                    onSelect = { choice = choice.by(quarters = it == 1, max = max) },
                )
                Spacer(Modifier.height(ThesisSpace.sectionGapData))
            }
            SectionHeader(kicker = ResearchSetupCopy.COMPANIES, headline = ResearchSetupCopy.picked(choice.picks.size, max))
            Spacer(Modifier.height(ThesisSpace.m))
            if (options.isNotEmpty()) {
                RowGroup {
                    options.forEach { option ->
                        row(CheckRowDividerInset) {
                            val on = option.ticker in picked
                            val name = option.name ?: addedNames[option.ticker]
                            val row: @Composable (Modifier) -> Unit = { modifier ->
                                CheckRow(
                                    title = name?.let { "${option.ticker} · $it" } ?: option.ticker,
                                    caption = option.note,
                                    checked = on,
                                    onCheckedChange = { choice = choice.toggle(option.ticker, max) },
                                    modifier = modifier,
                                    enabled = !full,
                                )
                            }
                            if (compare && on) {
                                ComparePeriodRow(
                                    ticker = option.ticker,
                                    company = CompanyCopy.shortName(name, option.ticker),
                                    choice = choice,
                                    periods = periods[option.ticker],
                                    max = max,
                                    open = open == option.ticker,
                                    onOpen = { open = option.ticker.takeIf { open != option.ticker } },
                                    onChoice = { choice = it },
                                    onRetry = { onNeedPeriods(listOf(option.ticker)) },
                                    row = row,
                                )
                            } else {
                                row(Modifier)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(ThesisSpace.s))
            }
            if (full) {
                Text(ResearchSetupCopy.full(max), style = ThesisType.caption, color = p.ink2)
            } else {
                CompanyField(
                    label = ResearchSetupCopy.ADD_COMPANY,
                    actionLabel = ResearchSetupCopy.ADD,
                    how = ResearchSetupCopy.ADD_COMPANY_HOW,
                    search = search,
                    watchlist = watchlist,
                    companyNames = companyNames,
                    onPick = { ticker, name ->
                        added = added + ticker
                        if (name != null) addedNames[ticker] = name
                        if (ticker !in picked) choice = choice.toggle(ticker, max)
                    },
                )
            }
            if (compare) {
                Spacer(Modifier.height(ThesisSpace.sectionGapData))
                SectionHeader(
                    kicker = ResearchSetupCopy.NUMBERS,
                    headline = ResearchSetupCopy.numbersPicked(rows.size),
                    actionLabel = ResearchSetupCopy.USUAL_NUMBERS.takeIf { rows != metrics.filter { it in NameMetric.Usual } },
                    onAction = { rowNames = NameMetric.Usual.map { it.name } },
                )
                Spacer(Modifier.height(ThesisSpace.m))
                RowGroup {
                    metrics.forEach { metric ->
                        row(CheckRowDividerInset) {
                            CheckRow(
                                title = metricLabel(metric),
                                caption = metricDefinition(metric, choice.quarterly),
                                checked = metric in rows,
                                onCheckedChange = { rowNames = if (it) rowNames + metric.name else rowNames - metric.name },
                            )
                        }
                    }
                }
            }
        }
    }
}
