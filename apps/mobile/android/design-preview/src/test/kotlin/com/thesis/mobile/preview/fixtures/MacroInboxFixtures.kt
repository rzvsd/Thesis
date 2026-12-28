package com.thesis.mobile.preview.fixtures

import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.MacroPast
import com.thesis.mobile.model.MacroPastPoint
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/**
 * WP-F fixtures (Macro Stress 5.9, Inbox 5.21): a fixed clock (Tue 25 Nov 2025, 09:30 in London), 90 days of macro
 * stress readings with the seven official inputs on the last two, and an Inbox across three days.
 */
object MacroInboxFixtures {
    val zone: ZoneId = ZoneId.of("Europe/London")
    val now: Instant = Instant.parse("2025-11-25T09:30:00Z")
    val clock: Clock = Clock.fixed(now, zone)
    val fmt = Fmt(clock, zone, is24h = true)

    // ---- Macro Stress

    // Initialised before macroHistory, which reads them.
    private val LastWeek = listOf(49.0, 50.0, 48.0, 49.0, 50.0, 49.0, 49.0, 55.0)
    private const val CurveOffset = 12.0
    private const val CurveFallback = 52.0

    private fun sub(id: String, provider: String, score: Double?, raw: Double?, notes: String?, weight: Double) =
        SentimentSubScoreView(
            inputName = id,
            provider = provider,
            available = true,
            weight = weight,
            normalizedScore = score,
            rawValue = raw,
            retrievedAt = "2025-11-24T21:00:00Z",
            notes = notes,
        )

    /** The five parts: rates 94, prices 72, dollar 50, jobs 30 and markets 28, which is 55. */
    private val latestInputs = listOf(
        sub("TREASURY_DAILY_10Y", "treasury", 97.0, 4.92, "rates|official|Treasury 10Y is 4.92 percent (2025-11-21).", 0.1),
        sub("TREASURY_DAILY_2Y", "treasury", 90.0, 4.58, "rates|official|Treasury 2Y is 4.58 percent (2025-11-21).", 0.1),
        sub("BLS_CPI_U_ALL_ITEMS", "bls", 72.0, 3.1, "inflation|official|CPI-U All Items is 3.1 percent_yoy (2025-10).", 0.2),
        sub("BLS_UNEMPLOYMENT_RATE", "bls", 25.0, 4.1, "labor|official|Unemployment Rate is 4.1 percent (2025-10).", 0.1),
        sub("UNEMPLOYMENT_RISE", "bls", 35.0, 0.1, "labor|official|Unemployment is 0.1 percentage_points (2025-10).", 0.1),
        sub("MARKET_STRESS", "ofr", 28.0, -2.27, "stress|official|OFR Financial Stress Index is -2.27 index (2025-11-20).", 0.2),
        sub("DOLLAR_OVER_A_YEAR", "federal_reserve", 50.0, 1.4, "dollar|official|US dollar is 1.4 percent_yoy (2025-11-14).", 0.2),
    )

    private val previousInputs = latestInputs.map {
        when (it.inputName) {
            "MARKET_STRESS" -> it.copy(normalizedScore = 6.0, rawValue = -3.1)
            "DOLLAR_OVER_A_YEAR" -> it.copy(normalizedScore = 43.0, rawValue = 0.6)
            else -> it
        }
    }

    private val past = MacroPast(
        since = "2007-02-02",
        higherThan = 66,
        yearAgo = MacroPastPoint("2024-11-22", 59.0),
        highest = MacroPastPoint("2008-10-31", 86.1),
        lowest = MacroPastPoint("2021-02-19", 25.2),
    )

    /** One real score a month from February 2007, as the server sends them for "Max". */
    val macroSince2007: List<SentimentSnapshotView> = """
        44 43 43 45 44 50 61 54 59 62 65 65 64 63 65 65 67 69 70 75 86 82 64 67 69 68 69 67 68 67 63 58 47
        45 57 58 57 54 57 65 58 46 50 49 46 47 51 42 42 48 48 53 51 53 52 58 60 57 56 55 52 56 55 59 54 53
        47 36 38 37 32 36 40 38 31 34 42 38 45 38 34 35 35 39 37 39 39 32 36 34 39 41 42 40 50 43 45 42 41
        42 47 43 51 50 46 48 51 52 51 44 47 51 45 43 36 40 45 50 46 45 45 45 43 39 36 27 33 33 34 28 31 27
        31 40 38 41 45 53 50 49 50 58 58 56 50 45 45 44 35 34 45 40 30 32 32 35 43 52 53 53 50 42 38 39 42
        30 27 29 26 27 30 30 30 38 33 36 36 43 45 51 60 62 66 69 70 70 69 78 76 74 73 66 69 69 60 59 60 55
        57 60 62 60 55 61 59 60 67 61 66 66 60 55 57 64 68 65 65 64 59 56 53 50 53 53 53 55
    """.trim().split(Regex("\\s+")).mapIndexed { i, score ->
        val date = YearMonth.of(2007, 2).plusMonths(i.toLong()).let { if (it == YearMonth.of(2025, 11)) it.atDay(21) else it.atEndOfMonth() }
        SentimentSnapshotView(
            id = "month-$date", marketDate = date.toString(), score = score.toDouble(), label = "", subScores = latestInputs,
            calculatedAt = "${date}T21:00:00Z",
        )
    }

    /** 90 daily readings ending Mon 24 Nov 2025 (ChartFixtures.stress90), the last two with inputs. */
    val macroHistory: List<SentimentSnapshotView> = ChartFixtures.stressDates.mapIndexed { i, date ->
        val last = i == ChartFixtures.stressDates.lastIndex
        val previous = i == ChartFixtures.stressDates.lastIndex - 1
        // The inputs' average on the last two days (49, then 55 when markets got more nervous), a flat
        // last week before them, and the gallery's 90-day stress curve, lowered, before that.
        val fromEnd = ChartFixtures.stressDates.lastIndex - i
        val score = when {
            fromEnd < LastWeek.size -> LastWeek[LastWeek.lastIndex - fromEnd]
            else -> (ChartFixtures.stress90[i] ?: CurveFallback) - CurveOffset
        }
        SentimentSnapshotView(
            id = "macro-$date",
            marketDate = date.toString(),
            score = score,
            label = "",
            subScores = when {
                last -> latestInputs
                previous -> previousInputs
                else -> emptyList()
            },
            past = past.takeIf { last },
            calculatedAt = "${date}T21:00:00Z",
        )
    }

    val macroCurrent: SentimentSnapshotView = macroHistory.last()

    // ---- Inbox

    private fun alert(
        id: String,
        type: String,
        category: String,
        title: String,
        body: String,
        createdAt: String,
        reason: String,
        ticker: String? = null,
        detail: String? = null,
        locked: Boolean = false,
        feedback: String? = null,
        mutedAt: String? = null,
        reportId: String? = null,
        warRoomId: String? = null,
        pulseDate: String? = null,
    ) = AlertLedgerItemView(
        id = id,
        notificationType = type,
        category = category,
        route = "inbox",
        title = title,
        body = body,
        detailBody = detail,
        detailLocked = locked,
        reasonCode = "watchlist",
        reasonText = reason,
        deliveryState = "delivered",
        feedbackState = feedback,
        mutedAt = mutedAt,
        ticker = ticker,
        reportId = reportId,
        pulseDate = pulseDate,
        createdAt = createdAt,
        updatedAt = createdAt,
        warRoomId = warRoomId,
    )

    val alerts: List<AlertLedgerItemView> = listOf(
        alert(
            "a1", "contrarian_alert", "thesis_drift",
            "NVDA thesis drifted on data center margin",
            "Gross margin guidance fell 2.1 points against the thesis assumption of a stable 75%.",
            "2025-11-25T08:12:00Z", "You follow NVDA", ticker = "NVDA",
            detail = "Data center gross margin, guided: 75.0% in Q2 FY26, 72.9% in Q3 FY26. The thesis assumed it holds above 74%.",
            reportId = "r-nvda",
        ),
        alert(
            "a2", "earnings_preview", "earnings",
            "AAPL reports Thursday after the close",
            "Consensus revenue $94.5B. Services growth is the line the thesis watches.",
            "2025-11-25T07:05:00Z", "Earnings within 3 days for a name you follow", ticker = "AAPL",
            warRoomId = "wr-aapl", locked = true,
        ),
        alert(
            "a3", "market_pulse_ready", "macro",
            "Today’s Pulse is ready",
            "Rates led the session; 3 of your names moved more than 2%.",
            "2025-11-25T06:30:00Z", "Daily Pulse", pulseDate = "2025-11-25",
        ),
        alert(
            "a4", "macro_stress", "macro",
            "Market pressure rose 6 points to 55",
            "The Treasury 10-year yield moved into high pressure.",
            "2025-11-24T21:40:00Z", "Market pressure changed by 5 points or more", feedback = "useful",
        ),
        alert(
            "a5", "contrarian_alert", "thesis_drift",
            "MSFT cloud growth slowed against the thesis",
            "Azure growth 33% vs the 35% the thesis assumed.",
            "2025-11-24T14:02:00Z", "You follow MSFT", ticker = "MSFT",
            detail = "Azure and other cloud services growth: 35% in Q4 FY25, 33% in Q1 FY26.",
        ),
        alert(
            "a6", "system_notice", "system",
            "Report refresh paused for TSLA",
            "The latest 10-Q is not in the filing index yet; the report keeps its last version.",
            "2025-11-24T09:15:00Z", "A report you follow could not refresh", ticker = "TSLA",
        ),
        alert(
            "a7", "earnings_preview", "earnings",
            "AMZN earnings call transcript is in",
            "AWS operating margin 36.9%, up from 35.5%.",
            "2025-11-21T22:10:00Z", "You follow AMZN", ticker = "AMZN", reportId = "r-amzn",
        ),
        alert(
            "a8", "weekly_digest", "macro",
            "Your weekly digest",
            "4 names changed this week; NVDA moved the most.",
            "2025-11-21T07:00:00Z", "Weekly digest",
            mutedAt = "2025-11-25T07:00:00Z",
        ),
    )

    /** The last visit: before this morning's three alerts. */
    val lastVisitAtMs: Long = Instant.parse("2025-11-25T06:00:00Z").toEpochMilli()
}
