package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.NamePriceParser
import com.thesis.mobile.model.NamePriceView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.SnapshotPoint
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.Tone
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.json.JSONObject
import org.junit.Test

/** The Names board model (5.10): rows, filters and their counts, sorts, pager scope, follow errors, Notes grouping. */
class NamesModelTest {

    private val now = Instant.parse("2026-11-25T15:00:00Z")
    private val fmt = Fmt(Clock.fixed(now, ZoneOffset.UTC), ZoneOffset.UTC, is24h = true)
    private val visit = Instant.parse("2026-11-21T09:00:00Z").toEpochMilli()

    private fun snap(t: String, state: String, score: Double, report: String = "2026-11-01T00:00:00Z") = ThesisMonitorSnapshotView(
        ticker = t, state = state, reason = "$t reason", score = score, reportId = "rep-$t", reportGeneratedAt = report,
        lastDeepDiveAt = report, updatedAt = "2026-11-25T14:00:00Z",
    )

    private fun point(t: String, at: String, state: String, score: Double) =
        SnapshotPoint(t, Instant.parse(at).toEpochMilli(), state, score, 0.9, "rep-$t")

    private fun alert(id: String, t: String, created: String, category: String = "thesis", eventDate: String? = null, warRoom: String? = null) =
        AlertLedgerItemView(
            id = id, notificationType = category, category = category, route = "name", title = id, body = id,
            reasonCode = category, reasonText = id, deliveryState = "delivered", ticker = t, createdAt = created,
            updatedAt = created, warRoomId = warRoom, eventDate = eventDate,
        )

    private val inputs = BoardInputs(
        watchlist = listOf("aapl", "MSFT", "NVDA", "JPM", "COST"),
        snapshots = listOf(
            snap("AAPL", "intact", 0.78, "2026-11-10T00:00:00Z"),
            snap("MSFT", "weakened", 0.61, "2026-09-01T00:00:00Z"),
            snap("NVDA", "improved", 0.84, "2026-11-20T00:00:00Z"),
            snap("COST", "intact", 0.50, "2026-10-01T00:00:00Z"),
        ),
        alerts = listOf(
            alert("a1", "MSFT", "2026-11-23T10:00:00Z"),
            alert("a2", "MSFT", "2026-11-20T10:00:00Z"),
            alert("a3", "COST", "2026-11-24T08:00:00Z", category = "earnings", eventDate = "2026-12-03"),
        ),
        deltas = mapOf(
            "AAPL" to SnapshotDelta("AAPL", point("AAPL", "2026-11-25T14:00:00Z", "intact", 0.78), point("AAPL", "2026-11-21T08:00:00Z", "intact", 0.74)),
            "MSFT" to SnapshotDelta("MSFT", point("MSFT", "2026-11-25T14:00:00Z", "weakened", 0.61), point("MSFT", "2026-11-21T08:00:00Z", "intact", 0.62)),
        ),
        notedTickers = setOf("NVDA"),
        lastVisitAtMs = visit,
    )

    private val rows = buildBoardRows(inputs, fmt, now)

    @Test
    fun `rows keep watchlist order, upper-case tickers and read the score out of 100`() {
        assertEquals(listOf("AAPL", "MSFT", "NVDA", "JPM", "COST"), rows.map { it.ticker })
        assertEquals("Score 78", rows[0].figure)
        assertNull(rows.first { it.ticker == "JPM" }.figure)
        assertEquals(Tone.Unknown, rows.first { it.ticker == "JPM" }.stateTone)
    }

    @Test
    fun `changed means a state change or a score move since the last visit`() {
        val changed = rows.filter { it.changed }.map { it.ticker }
        assertEquals(listOf("AAPL", "MSFT"), changed)
        val msft = rows.first { it.ticker == "MSFT" }
        assertEquals("Holds up → Weaker, today", msft.line2)
        // The short #11 form: no unit, the weekday within the week (21 Nov 2026 is a Saturday).
        assertEquals("+4 since Sat", rows[0].figureCaption)
        assertEquals(Tone.Favourable, rows[0].figureTone)
        assertEquals("−1 since Sat", msft.figureCaption)
    }

    @Test
    fun `an unchanged score has no caption and a name without a reading shows its report age`() {
        val flat = inputs.copy(
            deltas = mapOf(
                "AAPL" to SnapshotDelta("AAPL", point("AAPL", "2026-11-25T14:00:00Z", "intact", 0.78), point("AAPL", "2026-11-21T08:00:00Z", "intact", 0.78)),
            ),
        )
        val built = buildBoardRows(flat, fmt, now)
        // #11: "none when unchanged" (Name's wider tile says "Unchanged since Sat").
        assertNull(built.first { it.ticker == "AAPL" }.figureCaption)
        assertNull(built.first { it.ticker == "AAPL" }.compactCaption)
        assertEquals(Tone.Neutral, built.first { it.ticker == "AAPL" }.figureTone)
        // Compact rows hold the change alone: no report age there, so the Δ column keeps one width.
        assertNull(built.first { it.ticker == "NVDA" }.compactCaption)
        assertEquals("+4 since Sat", rows[0].compactCaption)
        // The report's age, relative within 30 days (#11 "10-K · 23 days ago"), then the date.
        assertEquals("from 1 Oct", built.first { it.ticker == "COST" }.figureCaption)
        assertEquals("from 5 days ago", built.first { it.ticker == "NVDA" }.figureCaption)
    }

    @Test
    fun `brief days and signed points`() {
        val today = java.time.LocalDate.parse("2026-11-25")
        assertEquals("today", briefDay(today, today, fmt))
        assertEquals("Tue", briefDay(today.minusDays(1), today, fmt))
        assertEquals("Thu", briefDay(today.minusDays(6), today, fmt))
        assertEquals("18 Nov", briefDay(today.minusDays(7), today, fmt))
        assertEquals("+4", signedPoints(3.6))
        assertEquals("−9", signedPoints(-9.2))
    }

    @Test
    fun `a War Room in its earnings window counts as earnings soon without a dated alert`() {
        val withRoom = buildBoardRows(inputs.copy(warRooms = mapOf("AAPL" to "wr-1")), fmt, now)
        assertTrue(withRoom.first { it.ticker == "AAPL" }.earningsSoon)
        assertEquals(2, boardFilterCounts(withRoom)[BoardFilter.EarningsSoon])
    }

    @Test
    fun `only a War Room in its Live phase marks the row live`() {
        val window = buildBoardRows(inputs.copy(warRooms = mapOf("AAPL" to "wr-1")), fmt, now)
        assertTrue(window.none { it.live })
        val live = buildBoardRows(inputs.copy(warRooms = mapOf("AAPL" to "wr-1"), liveWarRooms = setOf("aapl")), fmt, now)
        assertEquals(listOf("AAPL"), live.filter { it.live }.map { it.ticker })
    }

    @Test
    fun `nothing reads as changed before the first visit`() {
        val first = buildBoardRows(inputs.copy(lastVisitAtMs = 0L), fmt, now)
        assertTrue(first.none { it.changed })
        assertTrue(first.all { it.newAlerts == 0 })
    }

    @Test
    fun `new alerts count only alerts after the last visit`() {
        assertEquals(1, rows.first { it.ticker == "MSFT" }.newAlerts)
    }

    @Test
    fun `muted alerts are not new alerts`() {
        val muted = inputs.copy(alerts = inputs.alerts.map { if (it.id == "a1") it.copy(mutedAt = "2026-11-24T00:00:00Z") else it })
        assertEquals(0, buildBoardRows(muted, fmt, now).first { it.ticker == "MSFT" }.newAlerts)
    }

    @Test
    fun `filter counts match the filtered rows for every chip`() {
        val counts = boardFilterCounts(rows)
        BoardFilter.entries.forEach { f -> assertEquals(f.name, filterBoard(rows, f).size, counts[f]) }
        assertEquals(5, counts[BoardFilter.All])
        assertEquals(1, counts[BoardFilter.AtRisk])
        assertEquals(1, counts[BoardFilter.EarningsSoon])
        assertEquals(1, counts[BoardFilter.WithNotes])
    }

    @Test
    fun `state sort puts the most at risk first and pins the focus ticker`() {
        assertEquals("MSFT", sortBoard(rows, BoardSort.State).first().ticker)
        val pinned = buildBoardRows(inputs.copy(focusTicker = "cost"), fmt, now)
        assertEquals("COST", sortBoard(pinned, BoardSort.State).first().ticker)
    }

    @Test
    fun `score sort is lowest first with no score last, age sort is oldest report first`() {
        val byScore = sortBoard(rows, BoardSort.Score).map { it.ticker }
        assertEquals(listOf("COST", "MSFT", "AAPL", "NVDA", "JPM"), byScore)
        val byAge = sortBoard(rows, BoardSort.ReportAge).map { it.ticker }
        assertEquals("JPM", byAge.first())
        assertEquals("MSFT", byAge[1])
        assertEquals(listOf("AAPL", "COST", "JPM", "MSFT", "NVDA"), sortBoard(rows, BoardSort.Ticker).map { it.ticker })
    }

    @Test
    fun `pager scope round-trips and orders the board like the screen`() {
        val scope = namesPagerScope(BoardFilter.Changed, BoardSort.Score)
        assertEquals(BoardFilter.Changed to BoardSort.Score, parseNamesPagerScope(scope))
        assertEquals(BoardFilter.All to BoardSort.State, parseNamesPagerScope("nonsense"))
        assertEquals(listOf("MSFT", "AAPL"), namesBoardOrder(scope, inputs, now))
    }

    @Test
    fun `follow rejects a ticker already followed and a malformed one`() {
        assertEquals("AAPL is already on your list.", followError("aapl", listOf("AAPL")))
        assertTrue(followError("not a ticker!", emptyList()) != null)
        assertNull(followError("BRK.B", listOf("AAPL")))
    }

    @Test
    fun `notes group by ticker, newest note first, with the earlier count`() {
        val notes = listOf(
            NoteTrailEntry("r1", "AAPL", "old", "2025-11-01T00:00:00Z", "FY2025", null),
            NoteTrailEntry("r2", "AAPL", "new", "2026-11-01T00:00:00Z", "FY2026", null),
            NoteTrailEntry("r3", "MSFT", "msft", "2026-10-01T00:00:00Z", "FY2026", null),
            NoteTrailEntry("r4", "MSFT", "   ", "2026-11-20T00:00:00Z", "Q1 FY27", null),
        )
        val groups = groupNotes(notes)
        assertEquals(listOf("AAPL", "MSFT"), groups.map { it.ticker })
        assertEquals("new", groups[0].latest.text)
        assertEquals(1, groups[0].earlier)
        assertEquals("msft", groups[1].latest.text)
        assertEquals(listOf("MSFT"), filterNotes(groups, "msft").map { it.ticker })
        assertFalse(filterNotes(groups, "zzz").isNotEmpty())
    }

    @Test
    fun `a note that names another company stands under both`() {
        val notes = listOf(
            NoteTrailEntry("company:AAPL", "AAPL", "Better margins.\n\n\$TSLA", "2026-11-01T00:00:00Z", null, null),
            NoteTrailEntry("r3", "MSFT", "msft", "2026-10-01T00:00:00Z", "FY2026", null),
        )
        val groups = groupNotes(notes)
        assertEquals(listOf("AAPL", "TSLA", "MSFT"), groups.map { it.ticker })
        assertEquals(
            listOf("also about Tesla", "Note on Apple", "FY2026"),
            groups.map { groupNoteSource(it, mapOf("AAPL" to "Apple Inc.", "TSLA" to "Tesla, Inc.")) },
        )
    }

    // Phone test N-03: rows say their state in words, and a name with a last close shows price and day change.
    @Test
    fun `line 2 leads with the state in words`() {
        assertEquals("Holds up · AAPL reason", rows[0].line2)
        // A state change already names both states.
        assertEquals("Holds up → Weaker, today", rows.first { it.ticker == "MSFT" }.line2)
        // No snapshot and no report: the one phrase, not doubled.
        assertEquals(NamesCopy.NO_REPORT, rows.first { it.ticker == "JPM" }.line2)
    }

    @Test
    fun `a last close takes the trailing block and the score moves into line 2`() {
        val prices = mapOf(
            "AAPL" to NamePriceView("AAPL", 1234.5, "2026-11-24", 1219.6, 1.2217),
            "JPM" to NamePriceView("JPM", 301.0, "2026-11-25", null, null),
            "COST" to NamePriceView("COST", 900.0, "2026-11-24", 912.0, -1.3158),
        )
        val built = buildBoardRows(inputs.copy(prices = prices), fmt, now)
        val aapl = built.first { it.ticker == "AAPL" }
        assertEquals("$1,234.50", aapl.figure)
        assertEquals("$1,234.50", aapl.price)
        assertEquals("+1.22% · Tue", aapl.figureCaption)
        assertEquals(Tone.Favourable, aapl.figureTone)
        assertEquals("+1.22% · Tue", aapl.compactCaption)
        assertEquals("Holds up · Score 78 · AAPL reason", aapl.line2)
        // The score still drives sorting and filters.
        assertEquals(78.0, aapl.score!!, 0.01)
        val cost = built.first { it.ticker == "COST" }
        assertEquals("${Fmt.MINUS}1.32% · Tue", cost.figureCaption)
        assertEquals(Tone.Unfavourable, cost.figureTone)
        // No earlier close: the caption dates the close alone.
        val jpm = built.first { it.ticker == "JPM" }
        assertEquals("$301.00", jpm.figure)
        assertEquals("Close · today", jpm.figureCaption)
        assertEquals("Close · today", jpm.compactCaption)
        // A name without a price keeps the score in the trailing block.
        assertEquals("Score 84", built.first { it.ticker == "NVDA" }.figure)
        assertNull(built.first { it.ticker == "NVDA" }.price)
    }

    @Test
    fun `price rows parse dated positive closes only`() {
        val json = JSONObject(
            """{"data":[
              {"ticker":"aapl","close":202,"market_date":"2026-12-01","previous_close":200,"change_pct":1},
              {"ticker":"MSFT","close":410.5,"market_date":"2026-12-01","previous_close":null,"change_pct":null},
              {"ticker":"BAD","close":0,"market_date":"2026-12-01"},
              {"ticker":"NODATE","close":5,"market_date":"yesterday"},
              {"ticker":"CALC","close":110,"market_date":"2026-12-01","previous_close":100}
            ]}""",
        )
        val parsed = NamePriceParser.parse(json)
        assertEquals(listOf("AAPL", "MSFT", "CALC"), parsed.keys.toList())
        assertEquals(1.0, parsed.getValue("AAPL").changePct!!, 1e-9)
        assertNull(parsed.getValue("MSFT").changePct)
        assertEquals(10.0, parsed.getValue("CALC").changePct!!, 1e-9)
        assertTrue(NamePriceParser.parse(null).isEmpty())
        assertTrue(NamePriceParser.parse(JSONObject("{}")).isEmpty())
    }

    // Phone test N-05: the add field keeps ticker and company-name characters only, at most ADD_FIELD_MAX.
    @Test
    fun `the add field drops markup characters and caps its length`() {
        assertEquals("BRK.B", sanitizeAddInput("BRK.B"))
        assertEquals("AT&T", sanitizeAddInput("AT&T<>%"))
        assertEquals("ab", sanitizeAddInput("<a>%b"))
        assertEquals("McDonald's", sanitizeAddInput("  McDonald's"))
        assertEquals("ab", sanitizeAddInput("a\nb%"))
        assertEquals(ADD_FIELD_MAX, sanitizeAddInput("A".repeat(300)).length)
        assertEquals("Apple Inc", sanitizeAddInput("Apple Inc"))
        // Phone re-test N-05: a 26-letter paste is cut at 20 (tickers are short; 20 still fits a company name start).
        assertEquals(20, sanitizeAddInput("ABCDEFGHIJKLMNOPQRSTUVWXYZ").length)
    }

    // Phone re-test R-4: a name followed a moment ago has no report, so its company name comes from the price answer.
    @Test
    fun `price answers carry company names for every followed name`() {
        val json = JSONObject(
            """{"data":[{"ticker":"AAPL","close":202,"market_date":"2026-12-01"}],
              "companies":{"aapl":"APPLE INC","MSFT":"MICROSOFT CORP","BRK.B":"BERKSHIRE HATHAWAY INC","X":"  "}}""",
        )
        val board = NamePriceParser.parseBoard(json)
        assertEquals(listOf("AAPL"), board.prices.keys.toList())
        assertEquals(
            mapOf("AAPL" to "APPLE INC", "MSFT" to "MICROSOFT CORP", "BRK.B" to "BERKSHIRE HATHAWAY INC"),
            board.companies,
        )
        assertTrue(NamePriceParser.parseBoard(null).companies.isEmpty())
        assertTrue(NamePriceParser.parseBoard(JSONObject("""{"data":[]}""")).companies.isEmpty())
    }
}
