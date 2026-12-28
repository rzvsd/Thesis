package com.thesis.mobile.preview.fixtures

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompanyFilingView
import com.thesis.mobile.model.CompanyKeyNumbersView
import com.thesis.mobile.model.CompanyQuarterView
import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.CompanyYearView
import com.thesis.mobile.model.EightCheckView
import com.thesis.mobile.model.EightChecksView
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.ConvictionJournalEntryView
import com.thesis.mobile.model.ConvictionThesisSnapshotView
import com.thesis.mobile.model.DeepDiveChangeSummaryView
import com.thesis.mobile.model.DeepDiveTopChangeView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.HoldingsImportResultView
import com.thesis.mobile.model.HoldingsImportRowErrorView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.SnapshotPoint
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Fixture data for NamesRenders, NameRenders and their semantics tests: eight followed names on 25 Nov 2026,
 * 15:00 UTC, with a last Names visit on 21 Nov. Values are illustrative.
 */
object NamesFixtures {

    val now: Instant = Instant.parse("2026-11-25T15:00:00Z")
    val fmt = Fmt(Clock.fixed(now, ZoneOffset.UTC), ZoneOffset.UTC, is24h = true)
    val lastVisitAtMs: Long = Instant.parse("2026-11-21T09:00:00Z").toEpochMilli()

    /** Provides the fixed-clock formatter, so dates read the same on every run. */
    @Composable
    fun Clocked(content: @Composable () -> Unit) {
        CompositionLocalProvider(LocalFmt provides fmt) { content() }
    }

    val watchlist = listOf("AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "COST", "TSLA", "JPM")

    val companyNames = mapOf(
        "AAPL" to "Apple Inc.",
        "MSFT" to "Microsoft Corporation",
        "NVDA" to "NVIDIA Corporation",
        "AMZN" to "Amazon.com, Inc.",
        "GOOGL" to "Alphabet Inc.",
        "COST" to "Costco Wholesale Corporation",
        "TSLA" to "Tesla, Inc.",
        "JPM" to "JPMorgan Chase & Co.",
    )

    /** Scores as the server sends them: one with every question, the rest without details. */
    val scores: Map<String, CompanyScore> = run {
        fun check(key: String, passed: Boolean?, unit: String, value: Double?, before: Double? = null) = EightCheckView(key, passed, unit, value, before)
        fun short(passed: Int, known: Int) = CompanyScore.Known(EightChecksView(passed, known, 2026, "USD", emptyList()))
        mapOf(
            "AAPL" to CompanyScore.Known(
                EightChecksView(
                    6, 8, 2026, "USD",
                    listOf(
                        check("profit", true, "money", 112.0e9),
                        check("cash_left", true, "money", 98.8e9),
                        check("cash_backs_profit", false, "money", 111.5e9, 112.0e9),
                        check("sales_up", true, "money", 416.2e9, 391.0e9),
                        check("profit_per_share_up", true, "per_share", 7.46, 6.08),
                        check("margin_up", true, "percent", 32.0, 31.5),
                        check("debt_down", true, "percent", 27.5, 29.3),
                        check("few_new_shares", false, "shares", 15.4e9, 15.0e9),
                    ),
                ),
            ),
            "MSFT" to short(8, 8), "NVDA" to short(6, 8), "AMZN" to short(5, 8), "GOOGL" to short(7, 8),
            "COST" to short(8, 8), "TSLA" to short(4, 8),
            // A bank: three questions are not asked, and it reports no margin (finding 07).
            "JPM" to CompanyScore.Known(
                EightChecksView(
                    4, 4, 2025, "USD",
                    listOf(
                        check("profit", true, "money", 57.0e9),
                        check("cash_left", null, "money", null).copy(asked = false),
                        check("cash_backs_profit", null, "money", null).copy(asked = false),
                        check("sales_up", true, "money", 182.4e9, 177.6e9),
                        check("profit_per_share_up", true, "per_share", 20.02, 19.75),
                        check("margin_up", null, "percent", null),
                        check("debt_down", null, "percent", null).copy(asked = false),
                        check("few_new_shares", true, "shares", 2.78e9, 2.88e9),
                    ),
                    kind = "bank",
                ),
            ),
        )
    }

    private fun snap(
        ticker: String,
        state: String,
        reason: String,
        score: Double,
        report: String,
        freshness: String = "current",
        freshnessScore: Double = 0.92,
        material: Int = 1,
        unreviewed: Int = 0,
        kill: String? = null,
        freshnessReason: String? = null,
    ) = ThesisMonitorSnapshotView(
        ticker = ticker, state = state, reason = reason, score = score, reportId = "rep-${ticker.lowercase()}",
        reportGeneratedAt = report, lastDeepDiveAt = report, materialEventsCount = material,
        unreviewedEventsCount = unreviewed, freshnessState = freshness, freshnessScore = freshnessScore,
        killSwitchTriggeredAt = kill, freshnessReason = freshnessReason, updatedAt = "2026-11-25T14:20:00Z",
    )

    val snapshots = listOf(
        snap("AAPL", "intact", "Services growth still carries margins through the hardware cycle.", 0.78, "2026-11-13T13:00:00Z"),
        snap(
            "MSFT", "weakened", "Capital spending grew faster than cloud revenue for a second quarter.", 0.61,
            "2026-11-12T13:00:00Z", freshness = "aging", freshnessScore = 0.71, material = 3, unreviewed = 2,
            freshnessReason = "Two filings since the report are not reviewed yet.",
        ),
        snap("NVDA", "improved", "Data-centre margins widened as supply caught up with orders.", 0.84, "2026-11-20T13:00:00Z"),
        snap(
            "AMZN", "unresolved", "The Deep Dive is too old to say if the story still holds up.", 0.48,
            "2026-09-30T13:00:00Z", freshness = "stale", freshnessScore = 0.32, material = 4, unreviewed = 4,
            freshnessReason = "The report is 56 days old and four events are not reviewed.",
        ),
        snap("GOOGL", "intact", "Search revenue held up while cloud losses narrowed.", 0.72, "2026-11-16T13:00:00Z"),
        snap("COST", "intact", "Membership renewals stayed above 90% in every region.", 0.81, "2026-11-12T13:00:00Z"),
        snap(
            "TSLA", "weakened", "Automotive gross margin fell for a fourth straight quarter.", 0.44, "2026-11-16T13:00:00Z",
            freshness = "triggered", freshnessScore = 0.55, material = 2, unreviewed = 1,
            kill = "2026-11-22T12:00:00Z", freshnessReason = "A kill-switch condition fired on 22 Nov.",
        ),
    )

    private fun point(ticker: String, atIso: String, state: String, score: Double) =
        SnapshotPoint(ticker, Instant.parse(atIso).toEpochMilli(), state, score, 0.9, "rep-${ticker.lowercase()}")

    val deltas: Map<String, SnapshotDelta> = mapOf(
        "AAPL" to SnapshotDelta("AAPL", point("AAPL", "2026-11-25T14:20:00Z", "intact", 0.78), point("AAPL", "2026-11-21T08:00:00Z", "intact", 0.74)),
        "MSFT" to SnapshotDelta("MSFT", point("MSFT", "2026-11-25T14:20:00Z", "weakened", 0.61), point("MSFT", "2026-11-21T08:00:00Z", "intact", 0.70)),
        "NVDA" to SnapshotDelta("NVDA", point("NVDA", "2026-11-25T14:20:00Z", "improved", 0.84), point("NVDA", "2026-11-21T08:00:00Z", "intact", 0.79)),
        "GOOGL" to SnapshotDelta("GOOGL", point("GOOGL", "2026-11-25T14:20:00Z", "intact", 0.72), point("GOOGL", "2026-11-21T08:00:00Z", "intact", 0.72)),
    )

    private fun alert(
        id: String,
        ticker: String,
        category: String,
        title: String,
        createdAt: String,
        eventDate: String? = null,
        warRoomId: String? = null,
    ) = AlertLedgerItemView(
        id = id, notificationType = if (category == "earnings") "earnings_window" else "thesis_drift",
        category = category, route = "name", title = title, body = title, reasonCode = category,
        reasonText = title, deliveryState = "delivered", ticker = ticker, createdAt = createdAt,
        updatedAt = createdAt, warRoomId = warRoomId, eventDate = eventDate,
    )

    val alerts = listOf(
        alert("a1", "MSFT", "thesis", "MSFT thesis weakened", "2026-11-23T10:00:00Z"),
        alert("a2", "MSFT", "filing", "MSFT filed a 10-Q", "2026-11-22T21:00:00Z"),
        alert("a3", "GOOGL", "earnings", "GOOGL reports on 3 Dec", "2026-11-24T08:00:00Z", eventDate = "2026-12-03", warRoomId = "wr-googl"),
        alert("a4", "COST", "earnings", "COST reports on 11 Dec", "2026-11-20T08:00:00Z", eventDate = "2026-12-11"),
        alert("a5", "TSLA", "thesis", "TSLA kill switch fired", "2026-11-22T12:00:00Z"),
        // The same AAPL alerts the Name fixture shows, so the board row ("1 new") and Name's tile agree.
        alert("n1", "AAPL", "filing", "AAPL filed its 10-K", "2026-11-01T21:00:00Z"),
        alert("n2", "AAPL", "thesis", "AAPL score rose 4 pts", "2026-11-24T08:00:00Z"),
        // JPM has no report yet, but its filing alert is a fact Name still shows.
        alert("a6", "JPM", "filing", "JPM filed a 10-Q", "2026-11-24T21:00:00Z"),
    )

    val warRooms = mapOf("GOOGL" to "wr-googl")

    val notes = listOf(
        NoteTrailEntry(
            "rep-aapl", "AAPL", "Services mix is the whole case. If the attach rate stalls below 1.4, revisit.",
            "2026-11-14T09:12:00Z", "FY2026", "The thesis holds: services keep margins up.",
        ),
        NoteTrailEntry(
            "rep-aapl-q3", "AAPL", "Services at a record again. The China drop is units, not price; watch the 10-K.",
            "2026-08-03T08:15:00Z", "Q3 FY26", "The thesis holds; China is the open question.",
        ),
        NoteTrailEntry(
            "rep-aapl-2025", "AAPL", "Watching China unit sales; one more weak quarter changes the picture.",
            "2025-11-06T18:40:00Z", "FY2025", "The thesis holds with a China caveat.",
        ),
        NoteTrailEntry(
            "rep-msft", "MSFT", "Capex is the question. I want cloud growth back above 30% before adding conviction.",
            "2026-11-13T07:30:00Z", "Q1 FY27", "The thesis is weaker: spending runs ahead of revenue.",
        ),
        NoteTrailEntry(
            "rep-cost", "COST", "Renewal rate is the tell. Fee increase landed without churn.",
            "2026-11-13T12:00:00Z", "FY2026", "The thesis holds.",
        ),
    )

    val suggestions = listOf(
        TickerSearchItem("AAPL", "Apple Inc.", "NASDAQ"),
        TickerSearchItem("ADBE", "Adobe Inc.", "NASDAQ"),
        TickerSearchItem("AMD", "Advanced Micro Devices, Inc.", "NASDAQ"),
    )

    val importResult = HoldingsImportResultView(
        rows = 6,
        imported = listOf("AAPL", "MSFT", "V", "UNH"),
        newlyFollowed = listOf("V", "UNH"),
        errors = listOf(
            HoldingsImportRowErrorView(4, "BRK.B", "Ticker format not recognised."),
            HoldingsImportRowErrorView(6, null, "Shares must be a positive number."),
        ),
        watchlist = watchlist + listOf("V", "UNH"),
    )

    // ---- Name (5.11): AAPL with two reports, a change summary, five annual rows and a note trail. Margins are
    // percents (46.9 = 46.9%), as live reports store them (the worker's fact-pack `percent()`), like ResearchFixtures.

    private fun year(fy: Int, revenue: Double, gross: Double, op: Double, net: Double, fcf: Double, debt: Double, cash: Double, shares: Double) =
        FinancialHistoryRowView(
            period = "FY$fy", periodType = "annual", fiscalYear = fy, revenue = revenue, grossMargin = gross,
            operatingMargin = op, netIncome = net, freeCashFlow = fcf, debtTotal = debt, cashAndEquivalents = cash,
            sharesOutstanding = shares,
        )

    val annual = listOf(
        year(2022, 394.3e9, 43.3, 30.3, 99.8e9, 111.4e9, 120.1e9, 48.3e9, 16.07e9),
        year(2023, 383.3e9, 44.1, 29.8, 97.0e9, 99.6e9, 111.1e9, 61.6e9, 15.55e9),
        year(2024, 391.0e9, 46.2, 31.5, 93.7e9, 108.8e9, 106.6e9, 65.2e9, 15.12e9),
        year(2025, 416.2e9, 46.9, 32.0, 112.0e9, 98.8e9, 98.7e9, 55.4e9, 14.84e9),
        year(2026, 431.5e9, 47.2, 32.7, 118.4e9, 120.3e9, 94.2e9, 61.0e9, 14.61e9),
    )

    /**
     * The contract fixture's history (supabase/functions/_lib/reports/testdata/contract_fixtures.ts), as a live
     * report sends it: "2025-FY" periods and percent margins (operating_margin 32.2 = 32.2%).
     */
    val contractAnnual = listOf(
        FinancialHistoryRowView(
            period = "2025-FY", periodType = "annual", fiscalYear = 2025, revenue = 389e9, grossMargin = 44.0,
            operatingMargin = 32.2, netIncome = 97e9, freeCashFlow = 107e9, debtTotal = 111e9,
            cashAndEquivalents = 72e9, sharesOutstanding = 15.45e9,
        ),
        FinancialHistoryRowView(
            period = "2024-FY", periodType = "annual", fiscalYear = 2024, revenue = 372e9, grossMargin = 43.5,
            operatingMargin = 31.8, netIncome = 95e9, freeCashFlow = 102e9, debtTotal = 115e9,
            cashAndEquivalents = 70e9, sharesOutstanding = 15.53e9,
        ),
        FinancialHistoryRowView(
            period = "2023-FY", periodType = "annual", fiscalYear = 2023, revenue = 355e9, grossMargin = 42.8,
            operatingMargin = 31.0, netIncome = 91e9, freeCashFlow = 98e9, debtTotal = 119e9,
            cashAndEquivalents = 66e9, sharesOutstanding = 15.61e9,
        ),
    )

    val summary = ReportSummaryView(
        reportId = "rep-aapl",
        ticker = "AAPL",
        companyName = "Apple Inc.",
        generatedAt = "2026-11-13T13:00:00Z",
        filingPeriod = "FY2026",
        verdict = "The thesis holds: services keep margins up while hardware is flat.",
        changeSummary = DeepDiveChangeSummaryView(
            previousView = "Services growth offsets a soft hardware cycle, with China the open question.",
            currentView = "Services now carry the margin story on their own; China stabilised.",
            topChanges = listOf(
                DeepDiveTopChangeView("Services gross margin", "up", "high", "Mix shift to subscriptions.", "Each point of mix adds about 30 bps to the company margin."),
                DeepDiveTopChangeView("Greater China revenue", "down", "medium", "Unit sales fell 6%.", "The one region where the hardware cycle still bites."),
                DeepDiveTopChangeView("Capital returns", "mixed", "low", "Buybacks slowed, dividends rose.", "Share count still fell 1.5%."),
            ),
        ),
        annualHistory = annual,
    )

    val reports = listOf(
        ReportHistoryItem("rep-aapl", "job-1", "deep_dive", "AAPL", "2026-11-13T13:00:00Z"),
        // The 10-Q report the FY2026 report compared against (inside the server's 120-day window).
        ReportHistoryItem("rep-aapl-q3", "job-q", "deep_dive", "AAPL", "2026-08-02T13:00:00Z"),
        ReportHistoryItem("rep-aapl-2025", "job-0", "deep_dive", "AAPL", "2025-11-05T13:00:00Z"),
    )

    val journal = listOf(
        ConvictionJournalEntryView("j1", "AAPL", "report_generated", "report", "rep-aapl", "2026-11-13T13:00:00Z", "Deep Dive on the FY2026 10-K", "The thesis holds; services margin up 120 bps.", reportId = "rep-aapl", thesisSnapshot = ConvictionThesisSnapshotView(monitorState = "intact")),
        ConvictionJournalEntryView("j2", "AAPL", "alert", "alert", "a9", "2026-08-01T21:00:00Z", "Thesis state confirmed Intact", "Q3 services revenue at a record.", thesisSnapshot = ConvictionThesisSnapshotView(monitorState = "intact")),
        ConvictionJournalEntryView("j3", "AAPL", "war_room", "war_room", "wr-1", "2026-07-31T20:30:00Z", "Q3 earnings War Room", "Guidance kept; China down 6%."),
    )

    private val aaplSnapshot = snapshots.first { it.ticker == "AAPL" }

    /** The full Name: report, change summary, five years, two notes, alerts. */
    val detail = NameDetailView(
        ticker = "AAPL",
        snapshot = aaplSnapshot,
        delta = deltas["AAPL"],
        summary = summary,
        notesTrail = notes.filter { it.ticker == "AAPL" },
        alerts = alerts.filter { it.ticker == "AAPL" },
        reports = reports,
    )

    /** First report for the name: no change summary yet, no earlier notes. */
    val detailFirstReport = detail.copy(
        summary = summary.copy(changeSummary = null),
        notesTrail = emptyList(),
        reports = reports.take(1),
        delta = null,
    )

    /** A new report with no note yet while the earlier reports have one: Carry forward shows. */
    val detailCarryForward = detail.copy(notesTrail = notes.filter { it.ticker == "AAPL" && it.reportId != "rep-aapl" })

    /** A followed name with no report at all, but a filing alert since the last visit. */
    val detailNoReport = NameDetailView(
        ticker = "JPM", snapshot = null, delta = null, summary = null, notesTrail = emptyList(),
        alerts = alerts.filter { it.ticker == "JPM" }, reports = emptyList(),
    )

    /** JPM without a Deep Dive: key numbers, filings and a note of its own. Made-up figures for renders only. */
    val detailCompany = detailNoReport.copy(
        notesTrail = listOf(NoteTrailEntry(companyNoteKey("JPM"), "JPM", "Watch deposits and the card book.", "2026-11-22T10:00:00Z", null, null)),
        company = CompanyFactsView(
            ticker = "JPM",
            companyName = "JPMORGAN CHASE & CO",
            keyNumbers = CompanyKeyNumbersView(
                currency = "USD",
                years = listOf(
                    CompanyYearView(2023, "2023-12-31", 158.1e9, 49.6e9, 61.6e9, 13.0e9, 29.1e9, 16.23),
                    CompanyYearView(2024, "2024-12-31", 177.6e9, 58.5e9, 75.1e9, 11.0e9, 23.4e9, 19.75),
                    CompanyYearView(2025, "2025-12-31", 182.4e9, 57.0e9, 72.6e9, null, 21.7e9, 20.02),
                ),
                quarter = CompanyQuarterView("2026-09-30", 47.1e9, 42.7e9, 14.4e9, 12.9e9),
            ),
            filings = listOf("10-Q" to "Quarterly report (10-Q)", "8-K" to "Company news (8-K): results of operations and exhibits")
                .flatMap { (form, title) -> (1..4).map { CompanyFilingView("$form-$it", form, title, "2026-11-0${it}T21:00:00Z", "https://www.sec.gov/$form-$it") } }
                .sortedByDescending { it.acceptedAt },
            secUnavailable = false,
        ),
    )

    /** GOOGL: intact, with a stored report but no cached summary, a War Room in its window and an earnings date (3 Dec). */
    val detailWarRoom = NameDetailView(
        ticker = "GOOGL",
        snapshot = snapshots.first { it.ticker == "GOOGL" },
        delta = deltas["GOOGL"],
        summary = null,
        notesTrail = emptyList(),
        alerts = alerts.filter { it.ticker == "GOOGL" },
        reports = listOf(ReportHistoryItem("rep-googl", "job-g", "deep_dive", "GOOGL", "2026-11-16T13:00:00Z")),
    )

    /** GOOGL reports today: the War Room is in its Live phase (renders and tests of the LiveDot). */
    val alertsLive: List<AlertLedgerItemView> = alerts.map {
        if (it.id == "a3") it.copy(title = "GOOGL reports today", body = "GOOGL reports today", eventDate = "2026-11-25") else it
    }

    val detailWarRoomLive = detailWarRoom.copy(alerts = alertsLive.filter { it.ticker == "GOOGL" })

    val liveWarRooms: Set<String> = setOf("GOOGL")
}
