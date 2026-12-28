package com.thesis.mobile.preview

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.thesis.mobile.model.DcfChoice
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.preview.fixtures.MacroInboxFixtures
import com.thesis.mobile.preview.fixtures.ResearchFixtures
import com.thesis.mobile.preview.fixtures.ResearchToolsFixtures as F
import com.thesis.mobile.ui.screens.ChartPickSheet
import com.thesis.mobile.ui.screens.CompareNamesScreen
import com.thesis.mobile.ui.screens.DcfPickScreen
import com.thesis.mobile.ui.screens.DcfScreen
import com.thesis.mobile.ui.screens.MacroStressScreen
import com.thesis.mobile.ui.screens.MacroWeightSheet
import com.thesis.mobile.ui.screens.NameMetric
import com.thesis.mobile.ui.screens.ResearchSetupFor
import com.thesis.mobile.ui.screens.ResearchSetupScreen
import com.thesis.mobile.ui.screens.ScenarioStressScreen
import com.thesis.mobile.ui.screens.TickerSearch
import com.thesis.mobile.ui.screens.companyOptions
import org.junit.Test

/**
 * The customizable Research tools, on real figures from the companies' filings: Compare with chosen companies and
 * rows, the page that picks them, the DCF calculator, the weights of Macro Stress and the size of a stress scenario.
 * Run: `gradle -p design-preview test -PrendersOnly -Pscreens.only='^tools-'`.
 */
class ResearchToolsRenders {
    private val search = TickerSearch(emptyList(), null) {}

    // ---- Compare

    @Composable
    private fun Compare(
        tickers: List<String>,
        rows: List<NameMetric> = NameMetric.Usual,
        chart: Boolean = false,
        metric: NameMetric = NameMetric.Revenue,
        mode: Int = 0,
    ) = ResearchFixtures.Fixed {
        CompareNamesScreen(
            state = F.compare(tickers), onBack = {}, rows = rows, onCustomize = {}, onOpenName = {},
            initialShowChart = chart, chartMetric = metric, initialChartMode = mode, zone = ResearchFixtures.zone,
        )
    }

    @Test fun compareFive() { renderScreen("tools-compare-five") { Compare(listOf("AAPL", "LLY", "ORCL", "NVDA", "KO")) } }
    @Test fun compareGaps() { renderScreen("tools-compare-gaps") { Compare(F.watchlist) } }
    @Test fun compareOwnRows() {
        renderScreen("tools-compare-own-rows") {
            Compare(listOf("AAPL", "MSFT", "NVDA"), listOf(NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount, NameMetric.Eps, NameMetric.Debt))
        }
    }
    @Test fun compareChart() { renderScreen("tools-compare-chart", heightDp = 2400, glow = false) { Compare(listOf("AAPL", "LLY", "ORCL", "NVDA", "KO"), chart = true) } }
    private val three = listOf("AAPL", "LLY", "NVDA")
    @Test fun compareChartMargin() { renderScreen("tools-compare-chart-margin", heightDp = 1800, glow = false) { Compare(three, chart = true, metric = NameMetric.Operating) } }
    @Test fun compareChartProfit() { renderScreen("tools-compare-chart-profit", heightDp = 2000, glow = false) { Compare(three, chart = true, metric = NameMetric.NetIncome, mode = 1) } }
    @Test fun compareChartNetCash() { renderScreen("tools-compare-chart-net-cash", heightDp = 2000, glow = false) { Compare(three, chart = true, metric = NameMetric.NetCash) } }
    @Test fun compareChartGaps() { renderScreen("tools-compare-chart-gaps", heightDp = 2400, glow = false) { Compare(F.watchlist, chart = true) } }
    @Test fun compareChartFont20() { renderScreen("tools-compare-chart-font20", fontScale = 2f, heightDp = 3400, glow = false) { Compare(three, chart = true, metric = NameMetric.Fcf) } }
    @Test fun compareChartSheet() {
        renderScreen("tools-compare-chart-sheet", glow = false) {
            Compare(three, chart = true)
            ChartPickSheet(NameMetric.entries - NameMetric.Discipline, NameMetric.Revenue, {}, {})
        }
    }
    @Test fun compareFiveFont20() { renderScreen("tools-compare-five-font20", fontScale = 2f, glow = false) { Compare(listOf("AAPL", "LLY", "ORCL", "NVDA", "KO")) } }

    // ---- The page that picks

    @Composable
    private fun Setup(use: ResearchSetupFor, tickers: List<String>) = ResearchFixtures.Fixed {
        ResearchSetupScreen(
            use = use, settings = ResearchSettings(), initial = tickers, history = F.history, watchlist = F.watchlist,
            companyNames = F.names, filingPeriods = F.periods, search = search, onDone = { _, _ -> }, onBack = {}, periods = F.comparePeriods,
        )
    }

    @Test fun setupCompare() { renderScreen("tools-setup-compare") { Setup(ResearchSetupFor.Compare, listOf("AAPL", "LLY", "ORCL")) } }
    @Test fun setupCompareFull() { renderScreen("tools-setup-compare-full", heightDp = 2400, glow = false) { Setup(ResearchSetupFor.Compare, listOf("AAPL", "LLY", "ORCL", "NVDA", "KO")) } }
    @Test fun setupStress() { renderScreen("tools-setup-stress", glow = false) { Setup(ResearchSetupFor.Stress, listOf("AAPL")) } }
    @Test fun setupFont20() { renderScreen("tools-setup-font20", fontScale = 2f, glow = false) { Setup(ResearchSetupFor.Compare, listOf("AAPL")) } }

    // ---- DCF

    @Composable
    private fun Dcf(ticker: String, first: DcfChoice = DcfChoice()) = ResearchFixtures.Fixed {
        var choice by remember { mutableStateOf(first) }
        DcfScreen(
            ticker = ticker, company = F.dcf(ticker), choice = choice, onChoice = { choice = it },
            onOtherCompany = {}, onCompare = {}, onRetry = {}, onBack = {},
        )
    }

    private val played = DcfChoice(growth = 9.0, shareChange = -10.0, price = 255.0)

    @Test fun dcfPick() {
        renderScreen("tools-dcf-pick") {
            ResearchFixtures.Fixed {
                DcfPickScreen(
                    options = companyOptions(F.history, F.watchlist, emptyList(), F.names, F.periods),
                    search = search, watchlist = F.watchlist, companyNames = F.names, onPick = {}, onBack = {}, last = "BKNG",
                )
            }
        }
    }
    @Test fun dcf() { renderScreen("tools-dcf") { Dcf("AAPL") } }
    @Test fun dcfPlayed() { renderScreen("tools-dcf-played") { Dcf("AAPL", played) } }
    @Test fun dcfFull() { renderScreen("tools-dcf-full", heightDp = 2900, glow = false) { Dcf("AAPL", played) } }
    @Test fun dcfNoStart() { renderScreen("tools-dcf-no-start", glow = false) { Dcf("ORCL") } }
    @Test fun dcfNotReported() { renderScreen("tools-dcf-not-reported", glow = false) { Dcf("LLY") } }
    @Test fun dcfFont20() { renderScreen("tools-dcf-font20", fontScale = 2f, heightDp = 2400, glow = false) { Dcf("AAPL", played) } }
    @Test fun dcfNarrow() { renderScreen("tools-dcf-360", widthDp = 360, heightDp = 2400, glow = false) { Dcf("AAPL", played) } }

    // ---- Macro Stress

    private val weights = mapOf("MARKET_STRESS" to 3.0, "BLS_UNEMPLOYMENT_RATE" to 0.0)

    @Composable
    private fun Macro(weights: Map<String, Double>) = MacroInboxFixtures.run {
        MacroStressScreen(
            current = F.macroHistory.last(), history = F.macroHistory, selectedRangeDays = 30, sentimentError = null, onSelectRange = {},
            onBack = {}, weights = weights, onWeight = { _, _ -> },
        )
    }

    @Test fun macro() { renderScreen("tools-macro") { Macro(emptyMap()) } }
    @Test fun macroOwnMix() { renderScreen("tools-macro-own") { Macro(weights) } }
    @Test fun macroSheet() {
        renderScreen("tools-macro-sheet", glow = false) {
            var own by remember { mutableStateOf(weights) }
            Macro(own)
            MacroWeightSheet(F.macroHistory.last(), own, { id, w -> own = own + (id to w) }, { own = emptyMap() }, {})
        }
    }

    // ---- Scenario Stress

    @Composable
    private fun Stress(shocks: Map<String, Double>, selected: String = "usd_up_10") = ResearchFixtures.Fixed {
        ScenarioStressScreen(
            templates = F.templates, selectedScenarioId = selected, run = null, templatesError = null, runError = null,
            isLoadingTemplates = false, isRunning = false, companies = F.watchlist, onRefreshTemplates = {}, onSelectTemplate = {},
            onRunScenario = {}, onBack = {}, shocks = shocks, onShock = { _, _ -> }, onPickCompanies = {}, zone = ResearchFixtures.zone,
        )
    }

    @Test fun stress() { renderScreen("tools-stress") { Stress(mapOf("usd_up_10" to 20.0)) } }
    @Test fun stressFull() { renderScreen("tools-stress-full", heightDp = 1600, glow = false) { Stress(emptyMap(), "oil_120_spike") } }
}
