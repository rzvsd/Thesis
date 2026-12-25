package com.thesis.mobile.preview.fixtures

import com.thesis.mobile.model.CompanyFactsParser
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.DcfCompany
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.ScenarioShockView
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.model.SentimentSnapshotView
import org.json.JSONArray

/**
 * The customizable Research tools on real figures: `research-tools/companies.json` holds what the server's
 * `history.ts` made of the companies' SEC filings on 25 December 2026, in the shape of `GET /v1/companies/:ticker`.
 */
object ResearchToolsFixtures {
    val companies: Map<String, CompanyFactsView> by lazy {
        val text = checkNotNull(javaClass.getResource("/research-tools/companies.json")).readText()
        val rows = JSONArray(text)
        (0 until rows.length()).mapNotNull { CompanyFactsParser.parse(rows.getJSONObject(it)) }.associateBy { it.ticker }
    }

    val names: Map<String, String> = companies.mapValues { (_, c) -> c.companyName.orEmpty() }
    val watchlist = listOf("AAPL", "LLY", "ORCL", "SPCX")

    val history = listOf(
        ReportHistoryItem("dd-aapl", "j1", "deep_dive", "AAPL", "2026-11-20T08:00:00Z"),
        ReportHistoryItem("dd-nvda", "j2", "deep_dive", "NVDA", "2026-11-18T08:00:00Z"),
    )
    val periods = mapOf("dd-aapl" to "FY2026", "dd-nvda" to "FY2026")

    private fun report(ticker: String) = ReportSummaryView(
        reportId = "dd-${ticker.lowercase()}", ticker = ticker, companyName = names[ticker], generatedAt = "2026-11-20T08:00:00Z",
        filingPeriod = "2026-FY", verdict = null, changeSummary = null,
        annualHistory = companies.getValue(ticker).history.takeLast(5),
    )

    /** [tickers] compared; only AAPL and NVDA have a Deep Dive. A ticker the SEC has no years for stays empty. */
    fun compare(tickers: List<String>) = CompareNamesState(
        tickers = tickers,
        summaries = tickers.associateWith { t -> t.takeIf { it == "AAPL" || it == "NVDA" }?.let(::report) },
        companies = tickers.filter { it != "AAPL" && it != "NVDA" }.associateWith {
            companies[it] ?: CompanyFactsView(it, "$it Corp.", null, emptyList(), secUnavailable = false)
        },
        isLoading = false,
    )

    fun dcf(ticker: String) = companies.getValue(ticker).let {
        DcfCompany(ticker, it.companyName, it.history, it.historyCurrency ?: "USD", isLoading = false)
    }

    /** 90 days in the live shape: every day carries its inputs, each rated 25, 55 or 85, and scores their average. */
    val macroHistory: List<SentimentSnapshotView> = MacroInboxFixtures.macroHistory.mapIndexed { i, day ->
        val ratings = listOf(if (i < 40) 55.0 else 85.0, if (i < 70) 55.0 else 85.0, 55.0, 25.0, if (i in 30..60) 85.0 else if (i > 80) 25.0 else 55.0)
        val inputs = MacroInboxFixtures.macroCurrent.subScores.filter { it.available }.zip(ratings) { input, rating -> input.copy(normalizedScore = rating) }
        day.copy(score = ratings.average(), subScores = inputs, missingInputs = emptyList())
    }

    /** As `_lib/research/scenario_shocks.ts` sends them. */
    val templates = listOf(
        template("rates_higher_for_longer", "Rates stay high", ScenarioShockView("How much more interest do companies pay?", "0% is what each company paid in its last yearly report.", "{value}% more", null, 0.0, 200.0, 10.0, 0.0)),
        template("recession_in_6m", "Recession within 6 months", ScenarioShockView("How deep is the recession?", "100% is as bad as each company’s own worst year for sales since 2008.", "{value}% of its worst year", null, 50.0, 200.0, 10.0, 100.0)),
        template("usd_up_10", "Dollar rises 10%", ScenarioShockView("How much does the dollar rise?", "Money earned abroad is then worth less in dollars.", "{value}%", "Dollar rises {value}%", 1.0, 40.0, 1.0, 10.0)),
        template("ai_hype_burst", "AI excitement fades", ScenarioShockView("How much of the recent growth is lost?", "The sales a technology company added in the last three years.", "{value}% of three years", null, 10.0, 100.0, 10.0, 50.0)),
        template("oil_120_spike", "Oil jumps to $120", ScenarioShockView("What does a barrel of oil cost?", "Measured against oil at about $70 a barrel.", "\${value}", "Oil jumps to \${value}", 80.0, 200.0, 5.0, 120.0)),
    )

    private fun template(id: String, title: String, shock: ScenarioShockView) =
        ScenarioStressTemplateView(id, title, SUMMARIES.getValue(id), "", true, "", "", shock)

    private val SUMMARIES get() = mapOf(
        "rates_higher_for_longer" to "Borrowing stays expensive. Companies with a lot of debt feel it most.",
        "recession_in_6m" to "Sales fall as they did in each company’s worst year.",
        "usd_up_10" to "A stronger dollar cuts the value of foreign sales.",
        "ai_hype_burst" to "Spending on AI slows and the newest growth goes with it.",
        "oil_120_spike" to "Fuel and transport cost more; oil producers earn more.",
    )
}
