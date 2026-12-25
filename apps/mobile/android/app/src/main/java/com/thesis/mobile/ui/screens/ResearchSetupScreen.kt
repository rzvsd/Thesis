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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.ui.components.CheckRow
import com.thesis.mobile.ui.components.CheckRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.RunBar
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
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

/**
 * The page that picks companies (and, for Compare, the numbers) for a Research tool: the companies with a Deep Dive
 * first, then the followed names; any other US company can be typed in. Nothing changes until the bottom button is
 * tapped, so Back leaves the tool as it was.
 */
@Composable
fun ResearchSetupScreen(
    use: ResearchSetupFor,
    settings: ResearchSettings,
    /** The companies ticked when the page opens. */
    initial: List<String>,
    history: List<ReportHistoryItem>,
    watchlist: List<String>,
    companyNames: Map<String, String>,
    filingPeriods: Map<String, String>,
    search: TickerSearch,
    onDone: (tickers: List<String>, rows: List<NameMetric>) -> Unit,
    onBack: () -> Unit,
    padding: PaddingValues = PaddingValues(),
) {
    val p = LocalThesisPalette.current
    val compare = use == ResearchSetupFor.Compare
    val max = if (compare) ResearchSettings.COMPARE_MAX else ResearchSettings.STRESS_MAX
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    var picked by rememberSaveable(stateSaver = TickerListSaver) { mutableStateOf(initial.take(max)) }
    var added by rememberSaveable(stateSaver = TickerListSaver) { mutableStateOf(initial) }
    // The names of companies just added: the app knows no name for one it has never shown.
    val addedNames = remember { mutableStateMapOf<String, String>() }
    var rowNames by rememberSaveable(stateSaver = TickerListSaver) {
        mutableStateOf(NameMetric.of(settings.compareRows).map { it.name })
    }
    val rows = NameMetric.entries.filter { it.name in rowNames }
    val options = remember(history, watchlist, added, companyNames, filingPeriods) {
        companyOptions(history, watchlist, added, companyNames, filingPeriods)
    }
    val full = picked.size >= max
    val enough = picked.size >= if (compare) 2 else 1

    ResearchBarPage(
        title = if (compare) ResearchSetupCopy.COMPARE_TITLE else ResearchSetupCopy.STRESS_TITLE,
        onBack = onBack,
        padding = padding,
        collapsed = collapsed,
        bottomBar = {
            RunBar(
                label = if (compare) ResearchSetupCopy.compare(picked.size) else ResearchSetupCopy.use(picked.size),
                onClick = { onDone(picked, rows) },
                caption = when {
                    !enough -> if (compare) ResearchSetupCopy.PICK_TWO else ResearchSetupCopy.PICK_ONE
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
                deck = if (compare) ResearchSetupCopy.compareDeck(max) else ResearchSetupCopy.STRESS_DECK,
            )
            Spacer(Modifier.height(ThesisSpace.headerToSection))
            SectionHeader(kicker = ResearchSetupCopy.COMPANIES, headline = ResearchSetupCopy.picked(picked.size, max))
            Spacer(Modifier.height(ThesisSpace.m))
            if (options.isNotEmpty()) {
                RowGroup {
                    options.forEach { option ->
                        row(CheckRowDividerInset) {
                            val on = option.ticker in picked
                            CheckRow(
                                title = (option.name ?: addedNames[option.ticker])?.let { "${option.ticker} · $it" } ?: option.ticker,
                                caption = option.note,
                                checked = on,
                                onCheckedChange = { picked = if (it) picked + option.ticker else picked - option.ticker },
                                enabled = !full,
                            )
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
                        if (ticker !in picked) picked = picked + ticker
                    },
                )
            }
            if (compare) {
                Spacer(Modifier.height(ThesisSpace.sectionGapData))
                SectionHeader(
                    kicker = ResearchSetupCopy.NUMBERS,
                    headline = ResearchSetupCopy.numbersPicked(rows.size),
                    actionLabel = ResearchSetupCopy.USUAL_NUMBERS.takeIf { rows != NameMetric.Usual },
                    onAction = { rowNames = NameMetric.Usual.map { it.name } },
                )
                Spacer(Modifier.height(ThesisSpace.m))
                RowGroup {
                    NameMetric.entries.forEach { metric ->
                        row(CheckRowDividerInset) {
                            CheckRow(
                                title = metricLabel(metric),
                                caption = metricDefinition(metric),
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
