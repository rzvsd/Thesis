package com.thesis.mobile.preview

import androidx.compose.runtime.Composable
import com.thesis.mobile.model.ComparePeriods
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.FactPackFilingView
import com.thesis.mobile.model.FinancialAnalysisView
import com.thesis.mobile.model.IssuerView
import com.thesis.mobile.model.ReportFactPackView
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.preview.fixtures.ResearchFixtures
import com.thesis.mobile.preview.fixtures.ResearchToolsFixtures as F
import com.thesis.mobile.ui.screens.CompareNamesScreen
import com.thesis.mobile.ui.screens.CompareReportsScreen
import com.thesis.mobile.ui.screens.NameMetric
import com.thesis.mobile.ui.screens.ResearchSetupFor
import com.thesis.mobile.ui.screens.ResearchSetupScreen
import com.thesis.mobile.ui.screens.TickerSearch
import org.junit.Test

/**
 * Compare like with like, on real figures from the companies' filings: years, quarters, one company twice, and the page
 * that picks them. Run: `gradle -p design-preview test -PrendersOnly -Pscreens.only='^compare-'`.
 */
class ComparePeriodRenders {
    private val five = listOf("AAPL@Q", "AAPL@2025-Q4", "MSFT@Q", "NVDA@Q", "KO@Q")

    @Composable
    private fun Table(vararg keys: String, chart: Boolean = false, metric: NameMetric = NameMetric.Revenue, mode: Int = 0) = ResearchFixtures.Fixed {
        CompareNamesScreen(
            state = F.compare(keys.toList()), onBack = {}, onCustomize = {}, onOpenName = {}, initialShowChart = chart,
            chartMetric = metric, initialChartMode = mode, zone = ResearchFixtures.zone,
        )
    }

    @Test fun years() { renderScreen("compare-years") { Table("AAPL", "MSFT") } }
    @Test fun yearsNarrow() { renderScreen("compare-years-360", widthDp = 360) { Table("AAPL", "MSFT") } }
    @Test fun sameCompany() { renderScreen("compare-same-company", widthDp = 360, heightDp = 1800, glow = false) { Table("AAPL", "AAPL@2025-FY", "AAPL@2024-FY", chart = true) } }
    @Test fun quarters() { renderScreen("compare-quarters", heightDp = 1900, glow = false) { Table("AAPL@Q", "MSFT@Q", chart = true, metric = NameMetric.Operating) } }
    @Test fun quartersSales() { renderScreen("compare-quarters-sales", widthDp = 360, heightDp = 1900, glow = false) { Table("AAPL@Q", "AAPL@2025-Q4", "MSFT@Q", chart = true, mode = 1) } }
    @Test fun fiveColumns() { renderScreen("compare-five") { Table(*five.toTypedArray()) } }
    @Test fun fiveColumnsNarrow() { renderScreen("compare-five-360", widthDp = 360) { Table(*five.toTypedArray()) } }
    @Test fun bigFont() { renderScreen("compare-font20", widthDp = 360, heightDp = 1800, fontScale = 2f, glow = false) { Table("AAPL", "AAPL@2025-FY", "MSFT") } }

    // Honeywell counts its sales without a part it split off since Q3 2026, and has given only Q3 2025 again that way.
    @Test fun recounted() { renderScreen("compare-recounted", widthDp = 360, heightDp = 1900, glow = false) { Table("HON@Q", "HON@2025-Q3", "HON@2026-Q2", chart = true) } }
    @Test fun recountedBeside() { renderScreen("compare-recounted-two", heightDp = 1900, glow = false) { Table("HON@Q", "AAPL@Q", chart = true, metric = NameMetric.Operating) } }
    @Test fun quartersIndexed() { renderScreen("compare-quarters-nvda", heightDp = 1900, glow = false) { Table("AAPL@Q", "MSFT@Q", "NVDA@Q", chart = true) } }

    /** Honeywell's Deep Dive on [period]; [own] is what that Deep Dive itself counts for its sales, in billions. */
    private fun dive(period: String, own: Double? = null): DeepDiveReportView {
        val rows = F.companies.getValue("HON").quarterHistory.takeWhile { it.period != period } +
            F.companies.getValue("HON").quarterHistory.first { it.period == period }.let { if (own == null) it else it.copy(revenue = own * 1e9) }
        return DeepDiveReportView(
            reportId = "hon-$period", ticker = "HON", generatedAt = "2026-12-01T08:00:00Z", signalValue = null, confidenceLabel = null,
            confidenceScore = null, sections = emptyList(), issuer = IssuerView("Honeywell", null),
            financialAnalysis = FinancialAnalysisView(annualHistory = emptyList(), quarterlyHistory = rows),
            factPack = ReportFactPackView(FactPackFilingView("10-Q", period, null, null, null), emptyList(), rows),
        )
    }

    @Composable
    private fun Changed(newer: DeepDiveReportView, older: DeepDiveReportView) = ResearchFixtures.Fixed {
        CompareReportsScreen(state = ResearchFixtures.compareReports.copy(a = newer, b = older), onBack = {}, onOpenReport = {}, zone = ResearchFixtures.zone)
    }

    @Test fun changedNewerNumbers() { renderScreen("compare-changed-newer", widthDp = 360, heightDp = 1300, glow = false) { Changed(dive("2026-Q3"), dive("2025-Q3", own = 10.408)) } }
    @Test fun changedNoChange() { renderScreen("compare-changed-none", heightDp = 1300, glow = false) { Changed(dive("2026-Q3"), dive("2026-Q2")) } }

    @Composable
    private fun Setup(vararg keys: String, open: String? = null, periods: Map<String, ComparePeriods> = F.comparePeriods) = ResearchFixtures.Fixed {
        ResearchSetupScreen(
            use = ResearchSetupFor.Compare, settings = ResearchSettings(), initial = keys.toList(), history = F.history, watchlist = F.watchlist,
            companyNames = F.names, filingPeriods = F.periods, search = TickerSearch(emptyList(), null) {}, onDone = { _, _ -> }, onBack = {},
            periods = periods, initialOpen = open,
        )
    }

    @Test fun setupYears() { renderScreen("compare-setup-years", widthDp = 360) { Setup("AAPL", "LLY", "ORCL") } }
    @Test fun setupYearsOpen() { renderScreen("compare-setup-years-open", widthDp = 360, heightDp = 1100) { Setup("AAPL", "AAPL@2025-FY", "LLY", open = "AAPL") } }
    @Test fun setupQuarters() { renderScreen("compare-setup-quarters", heightDp = 1100) { Setup("AAPL@Q", "AAPL@2025-Q4", "LLY@Q", "ORCL@Q", "NVDA@Q", open = "AAPL") } }
    @Test fun setupOne() { renderScreen("compare-setup-one", glow = false) { Setup("AAPL", open = "AAPL") } }
    @Test fun setupTrouble() {
        val periods = F.comparePeriods + ("AAPL" to ComparePeriods(failed = true)) + ("LLY" to ComparePeriods(years = listOf("2025-FY")))
        renderScreen("compare-setup-trouble", heightDp = 1000, glow = false) { Setup("AAPL@Q", "LLY@Q", "ORCL@Q", open = "AAPL", periods = periods) }
    }
    @Test fun setupBigFont() { renderScreen("compare-setup-font20", widthDp = 360, heightDp = 1800, fontScale = 2f, glow = false) { Setup("AAPL", "AAPL@2025-FY", "LLY", open = "AAPL") } }
}
