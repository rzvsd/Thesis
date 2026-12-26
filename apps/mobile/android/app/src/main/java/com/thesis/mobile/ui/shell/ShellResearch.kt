package com.thesis.mobile.ui.shell

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import com.thesis.mobile.model.DcfChoice
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.ui.UiState
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.screens.CompareNamesScreen
import com.thesis.mobile.ui.screens.DcfPickScreen
import com.thesis.mobile.ui.screens.DcfScreen
import com.thesis.mobile.ui.screens.MacroStressScreen
import com.thesis.mobile.ui.screens.NameMetric
import com.thesis.mobile.ui.screens.ResearchScreen
import com.thesis.mobile.ui.screens.ResearchSetupFor
import com.thesis.mobile.ui.screens.ResearchSetupScreen
import com.thesis.mobile.ui.screens.ScenarioStressScreen
import com.thesis.mobile.ui.screens.TickerSearch
import com.thesis.mobile.ui.screens.compareStart
import com.thesis.mobile.ui.screens.companyOptions
import com.thesis.mobile.ui.screens.offeredHistory
import com.thesis.mobile.ui.screens.openedAtOf
import com.thesis.mobile.ui.screens.recentContinue
import com.thesis.mobile.ui.screens.recentHistory
import com.thesis.mobile.ui.screens.stressCompanies
import com.thesis.mobile.ui.screens.stressPick

/*
 * The Research tab: its root and the four tools the person can set up (Compare companies, the Stress test,
 * Market pressure, What is it worth?). How each is set up is `UiState.researchSettings`, kept on the phone.
 */

/** The Deep Dives whose companies a tool offers: without the ones the person removed or cleared ([offeredHistory]). */
internal fun UiState.offeredDives(): List<ReportHistoryItem> =
    offeredHistory(reportHistory, researchSettings, watchlist) { openedAtOf(it, reportOpenedAtMs, lastViewedReport) }

/** The Research root (5.12). */
@Composable
internal fun ShellContentScope.ResearchRoot(padding: PaddingValues) {
    val rowBounds = remember { RowBounds() }
    val settings = state.researchSettings
    val recent = remember(state.reportHistory, settings, state.watchlist, state.reportOpenedAtMs, state.lastViewedReport) {
        recentHistory(state.reportHistory, settings, state.watchlist) { openedAtOf(it, state.reportOpenedAtMs, state.lastViewedReport) }
    }
    ResearchScreen(
        ticker = state.selectedTicker.orEmpty(),
        recentHistory = recent,
        allHistory = state.reportHistory,
        onClearRecent = {
            val now = System.currentTimeMillis()
            // Until the list of companies is here nobody can say which ones are followed: the tools then keep theirs.
            actions.onSetResearch(if (state.watchlistLoaded) settings.cleared(now, state.watchlist) else settings.copy(recentClearedAtMs = now))
        },
        onTickerChange = { typed ->
            actions.onTickerChange(typed)
            actions.onSearchTickers(typed)
        },
        onRunReport = { actions.onRunDeepDive(state.selectedTicker.orEmpty()) },
        // A recent report grows from its row (4.5 container transform; PR-4b). A Pulse issue keeps the shared axis.
        // Opening a report leaves the root: the ticker field is cleared, so Back finds it empty (phone test D-12).
        onOpenReport = { reportId ->
            actions.onTickerChange("")
            navigator.pushFrom(rowBounds.take()) { actions.onOpenReport(reportId) }
        },
        onOpenPulse = { date ->
            rowBounds.take()
            actions.onOpenPulse(date)
        },
        onReportBounds = { _, bounds -> rowBounds.capture(bounds) },
        padding = padding,
        // History on the Research stack (5.12 "See all"); the root lists only the three latest.
        onSeeAllHistory = actions::onOpenHistory,
        suggestions = state.tickers,
        suggestionsQuery = state.tickersQuery,
        watchlist = state.watchlist,
        companyNames = state.companyNames,
        filingPeriods = state.filingPeriods,
        notedReportIds = state.notedReportIds,
        continueReading = recentContinue(state.lastViewedReport, settings, state.watchlist),
        openedAtMs = state.reportOpenedAtMs,
        onDismissContinue = actions::onDismissResumeCard,
        onResumeContinue = actions::onResumeLastViewed,
        // The same page as every other way in: the companies to tick, the last comparison (else your own) already ticked.
        onOpenCompareNames = {
            actions.onOpenResearchSetup(
                ResearchSetupFor.Compare.key,
                compareStart(settings, state.offeredDives(), state.watchlist),
            )
        },
        onOpenScenarioStress = { actions.onOpenScenarioStress() },
        onOpenMacroStress = actions::onOpenMacroStress,
        onOpenDcf = { actions.onOpenDcf(settings.dcfTicker) },
        onOpenWeeklyDigest = { actions.onOpenWeeklyDigest(state.sentimentCurrent?.marketDate) }
    )
}

/** A `CompareNames(tickers)` entry (5.26): loads its names when the ViewModel holds others, only while on top. */
@Composable
internal fun ShellContentScope.CompareNamesEntry(entry: NavEntry, destination: Destination.CompareNames, padding: PaddingValues) {
    val tickers = destination.tickers.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(tickers, onTop) { if (onTop) actions.onEnsureCompareNames(tickers) }
    val compare = state.compareNames?.takeIf { it.tickers == tickers.take(COMPARE_NAMES_MAX) }
    CompareNamesScreen(
        state = compare,
        onBack = { actions.onBack() },
        padding = padding,
        // Each report's own score; a summary cached before it carried one has none (the row is then left out).
        disciplines = compare?.summaries?.mapValues { (_, summary) -> summary?.valueDiscipline }.orEmpty(),
        onRetry = { actions.onEnsureCompareNames(tickers) },
        // "Get a Deep Dive" opens the Research flow with the ticker in the field (no silent build).
        onBuildReport = actions::onOpenResearchFor,
        onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        onOpenReport = { reportId, ticker -> actions.onOpenReport(reportId, ticker) },
        rows = NameMetric.of(state.researchSettings.compareRows),
        onCustomize = { actions.onOpenResearchSetup(ResearchSetupFor.Compare.key, tickers) },
        chartMetric = NameMetric.entries.firstOrNull { it.name == state.researchSettings.compareChart } ?: NameMetric.Revenue,
        onChartMetric = { metric ->
            actions.onSetResearch(state.researchSettings.copy(compareChart = metric.name.takeIf { metric != NameMetric.Revenue }))
        },
    )
}

@Composable
internal fun ShellContentScope.MacroStressEntry(padding: PaddingValues) {
    val settings = state.researchSettings
    MacroStressScreen(
        current = state.sentimentCurrent,
        history = state.sentimentHistory,
        selectedRangeDays = state.sentimentRangeDays,
        sentimentError = state.sentimentError,
        onSelectRange = actions::onSelectMacroRange,
        onBack = { actions.onBack() },
        padding = padding,
        refreshing = state.isMacroRefreshing,
        onRefresh = actions::onRefreshMacro,
        weights = settings.macroWeights,
        onWeight = { id, weight -> actions.onSetResearch(settings.withMacroWeight(id, weight)) },
        onResetWeights = { actions.onSetResearch(settings.copy(macroWeights = emptyMap())) },
    )
}

@Composable
internal fun ShellContentScope.ScenarioStressEntry(entry: NavEntry, destination: Destination.ScenarioStress, padding: PaddingValues) {
    // Like WarRoom(id): a restored entry (process death skips the Research tab refresh for 5 minutes)
    // loads its templates and the run it was opened on.
    // Only while it is the top entry, not as the page under a held back gesture.
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(entry.entryId, onTop) {
        if (onTop) actions.onEnsureScenarioStress(destination.runId, destination.scenarioId)
    }
    val settings = state.researchSettings
    val companies = destination.ticker?.let(::listOf) ?: stressCompanies(settings, state.watchlist)
    ScenarioStressScreen(
        templates = state.scenarioStressTemplates,
        selectedScenarioId = state.selectedScenarioStressId,
        run = state.scenarioStressRun,
        templatesError = state.scenarioStressTemplatesError,
        runError = state.scenarioStressRunError,
        isLoadingTemplates = state.isLoadingScenarioStressTemplates,
        isRunning = state.isRunningScenarioStress,
        companies = companies,
        onRefreshTemplates = actions::onRefreshScenarioTemplates,
        onSelectTemplate = actions::onSelectScenarioTemplate,
        onRunScenario = actions::onRunScenarioStress,
        onBack = { actions.onBack() },
        padding = padding,
        onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        shocks = settings.shocks,
        onShock = { template, size ->
            template.shock?.let { actions.onSetResearch(settings.withShock(template.scenarioId, size, usual = it.default)) }
        },
        onPickCompanies = { actions.onOpenResearchSetup(ResearchSetupFor.Stress.key, companies) },
        openedRunId = destination.runId,
        onCompare = ::openCompare,
    )
}

/** The page that picks a tool's companies; done, it gives way to the tool, which then shows them. */
@Composable
internal fun ShellContentScope.ResearchSetupEntry(destination: Destination.ResearchSetup, padding: PaddingValues) {
    val use = ResearchSetupFor.of(destination.use)
    val settings = state.researchSettings
    ResearchSetupScreen(
        use = use,
        settings = settings,
        initial = destination.tickers,
        history = state.offeredDives(),
        watchlist = state.watchlist,
        companyNames = state.companyNames,
        filingPeriods = state.filingPeriods,
        search = tickerSearch(),
        onDone = { tickers, rows ->
            when (use) {
                ResearchSetupFor.Compare -> {
                    val chosen = rows.takeUnless { it == NameMetric.Usual }?.map { it.name }
                    actions.onSetResearch(settings.copy(compareTickers = tickers, compareRows = chosen))
                    navigator.pop()
                    // Set up from a comparison: that one is replaced, so Back never walks through old ones.
                    if (navigator.tabTop.destination is Destination.CompareNames) {
                        navigator.replaceTop(Destination.CompareNames(tickers))
                    } else {
                        actions.onOpenCompareNames(tickers)
                    }
                }
                ResearchSetupFor.Stress -> {
                    actions.onSetResearch(settings.copy(stressTickers = stressPick(tickers, state.watchlist)))
                    navigator.pop()
                    // Opened from one company's page: the picked companies take its place.
                    val top = navigator.tabTop.destination
                    if (top is Destination.ScenarioStress && top.ticker != null) navigator.replaceTop(top.copy(ticker = null))
                }
            }
        },
        onBack = { actions.onBack() },
        padding = padding,
    )
}

@Composable
internal fun ShellContentScope.DcfEntry(entry: NavEntry, destination: Destination.Dcf, padding: PaddingValues) {
    val settings = state.researchSettings
    val ticker = destination.ticker?.trim()?.uppercase()?.ifBlank { null }
    if (ticker == null) {
        DcfPickScreen(
            options = companyOptions(state.offeredDives(), state.watchlist, emptyList(), state.companyNames, state.filingPeriods),
            search = tickerSearch(),
            watchlist = state.watchlist,
            companyNames = state.companyNames,
            onPick = actions::onOpenDcf,
            onBack = { actions.onBack() },
            padding = padding,
        )
        return
    }
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(ticker, onTop) { if (onTop) actions.onEnsureDcf(ticker) }
    DcfScreen(
        ticker = ticker,
        company = state.dcfCompany,
        choice = settings.dcf[ticker] ?: DcfChoice(),
        onChoice = { choice -> actions.onSetResearch(settings.withDcf(ticker, choice)) },
        onOtherCompany = { actions.onOpenDcf(null) },
        onCompare = { openCompare(listOf(ticker)) },
        onRetry = { actions.onEnsureDcf(ticker) },
        onBack = { actions.onBack() },
        companyName = state.companyNames[ticker],
        padding = padding,
    )
}

/** Compare, from any page about [tickers]: the page that picks companies and numbers, with these ticked. */
internal fun ShellContentScope.openCompare(tickers: List<String>) =
    actions.onOpenResearchSetup(ResearchSetupFor.Compare.key, tickers.take(COMPARE_NAMES_MAX))

@Composable
private fun ShellContentScope.tickerSearch(): TickerSearch =
    remember(state.tickers, state.tickersQuery, actions) { TickerSearch(state.tickers, state.tickersQuery, actions::onSearchTickers) }
