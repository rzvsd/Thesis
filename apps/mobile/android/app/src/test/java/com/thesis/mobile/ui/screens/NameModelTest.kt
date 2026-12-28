package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.ConvictionJournalEntryView
import com.thesis.mobile.model.ConvictionThesisSnapshotView
import com.thesis.mobile.model.DeepDiveChangeSummaryView
import com.thesis.mobile.model.DeepDiveTopChangeView
import com.thesis.mobile.model.EightChecksView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.Tone
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Name model (5.11): notes trail order, the report action, filings figures, Since the last report, pager. */
class NameModelTest {

    private val fmt = Fmt(Clock.fixed(Instant.parse("2026-11-25T15:00:00Z"), ZoneOffset.UTC), ZoneOffset.UTC, is24h = true)

    private val reports = listOf(
        ReportHistoryItem("r2024", "j0", "deep_dive", "AAPL", "2024-11-04T13:00:00Z"),
        ReportHistoryItem("r2026", "j2", "deep_dive", "AAPL", "2026-11-02T13:00:00Z"),
        ReportHistoryItem("r2025", "j1", "deep_dive", "AAPL", "2025-11-05T13:00:00Z"),
        ReportHistoryItem("rmsft", "j9", "deep_dive", "MSFT", "2026-11-03T13:00:00Z"),
    )

    private val trail = listOf(
        NoteTrailEntry("r2024", "AAPL", "2024 note", "2026-01-10T00:00:00Z", "FY2024", "Holds."),
        NoteTrailEntry("r2025", "AAPL", "2025 note", "2025-11-06T00:00:00Z", "FY2025", "Holds, China caveat."),
    )

    private val summary = ReportSummaryView(
        reportId = "r2026", ticker = "AAPL", companyName = "Apple Inc.", generatedAt = "2026-11-02T13:00:00Z",
        filingPeriod = "FY2026", verdict = "Services carry margins.", changeSummary = null, annualHistory = emptyList(),
    )

    private val detail = NameDetailView(
        ticker = "AAPL", snapshot = null, delta = null, summary = summary, notesTrail = trail, alerts = emptyList(), reports = reports,
    )

    @Test
    fun `notes trail is newest report first, by report date not note date, and leaves other tickers out`() {
        val notes = nameNotes(detail)
        assertEquals(listOf("r2026", "r2025", "r2024"), notes.map { it.reportId })
        assertEquals("", notes[0].text)
        assertEquals("2026", notes[0].filing)
        assertEquals("Services carry margins.", notes[0].verdict)
        assertEquals("2025 note", notes[1].text)
    }

    @Test
    fun `the current report heads the trail even when an older report is dated later`() {
        val odd = detail.copy(reports = reports + ReportHistoryItem("r-late", "j7", "deep_dive", "AAPL", "2026-11-20T00:00:00Z"))
        assertEquals("r2026", nameNotes(odd).first().reportId)
        assertEquals("r-late", nameNotes(odd)[1].reportId)
    }

    @Test
    fun `carry forward is offered by the trail when the newest note is empty and an older one is not`() {
        val notes = nameNotes(detail)
        assertTrue(notes.first().text.isBlank())
        assertTrue(notes.drop(1).any { it.text.isNotBlank() })
    }

    @Test
    fun `a stored report opens and never builds`() {
        assertEquals(NameReportAction.Open("r2026"), nameReportAction(detail))
        val onlySnapshot = detail.copy(
            summary = null, reports = emptyList(),
            snapshot = ThesisMonitorSnapshotView("AAPL", "intact", "r", 0.7, reportId = "rs", updatedAt = "2026-11-25T00:00:00Z"),
        )
        assertEquals(NameReportAction.Open("rs"), nameReportAction(onlySnapshot))
        val onlyHistory = detail.copy(summary = null)
        assertEquals(NameReportAction.Open("r2026"), nameReportAction(onlyHistory))
    }

    @Test
    fun `build is offered only when no report exists`() {
        val none = NameDetailView("JPM", null, null, null, emptyList(), emptyList(), emptyList())
        assertEquals(NameReportAction.Build, nameReportAction(none))
        // Notes no longer need a report (free app, 2026-12-22): the one entry is the empty note on the company.
        assertEquals(listOf("company:JPM" to ""), nameNotes(none).map { it.reportId to it.text })
    }

    /** Margins in percent, as live reports store them (`percent()` in the worker's fact-pack ingest: 32.0). */
    private fun year(
        fy: Int, revenue: Double?, op: Double?, fcf: Double?, debt: Double?, cash: Double?, shares: Double?,
        gross: Double? = null, net: Double? = null,
    ) =
        FinancialHistoryRowView(
            period = "FY$fy", periodType = "annual", fiscalYear = fy, revenue = revenue, operatingMargin = op,
            freeCashFlow = fcf, debtTotal = debt, cashAndEquivalents = cash, sharesOutstanding = shares,
            grossMargin = gross, netIncome = net,
        )

    @Test
    fun `filings figures compare the latest annual row with the one before, ignoring quarters`() {
        val rows = listOf(
            year(2026, 110.0, 32.0, 22.0, 30.0, 50.0, 95.0),
            year(2025, 100.0, 30.0, 25.0, 40.0, 30.0, 100.0),
            FinancialHistoryRowView(period = "Q1 FY2027", periodType = "quarterly", fiscalYear = 2027, fiscalQuarter = 1, revenue = 30.0),
        )
        val f = filingsFigures(rows)!!
        assertEquals("2026", f.period)
        assertEquals("2025", f.priorPeriod)
        assertEquals(0.10, f.growth!!, 1e-9)
        assertEquals(0.20, f.fcfMargin!!, 1e-9)
        assertEquals(20.0, f.netCash!!, 1e-9)
        assertEquals(-10.0, f.priorNetCash!!, 1e-9)
        assertEquals(-0.05, f.shareChange!!, 1e-9)

        val kpis = filingsKpis(f)
        assertEquals(6, kpis.size)
        assertTrue("every figure names its period", kpis.all { it.label.endsWith("2026") })
        assertEquals("+2.0 points", kpis[2].delta)
        assertEquals(Tone.Favourable, kpis[2].deltaTone)
        assertEquals("−5.0 points", kpis[3].delta)
        assertEquals("+10.0%", kpis[1].value)
        assertTrue(kpis.drop(1).all { it.reference?.contains("2025") == true })
    }

    @Test
    fun `percent margins from a live report read as percents, never x100`() {
        // The contract fixture's shape: operating_margin 32.2 means 32.2% (deep_dive_v2/adapter.ts).
        val rows = listOf(
            year(2026, 431.5e9, 32.0, 120.3e9, 94.2e9, 61.0e9, 14.61e9, gross = 47.2, net = 118.4e9),
            year(2025, 416.2e9, 31.3, 98.8e9, 98.7e9, 55.4e9, 14.84e9, gross = 46.9, net = 112.0e9),
        )
        val f = filingsFigures(rows)!!
        assertEquals(32.0, f.operatingMargin!!, 1e-9)
        val tile = filingsKpis(f)[2]
        assertEquals("Operating margin, 2026", tile.label)
        assertEquals("32.0%", tile.value)
        assertEquals("+0.7 points", tile.delta)
        assertEquals("32.0%", filingsSource(f, 2).inputs.first().second)
        // The sheet's way out to the report the figures came from (#47), only when there is one to open.
        assertTrue(filingsSource(f, 2).evidence.isEmpty())
        assertEquals("Open the 2026 Deep Dive", filingsSource(f, 2) {}.evidence.single().label)
        val table = filingsTable(f)
        assertEquals(listOf("47.2%", "46.9%"), table.rows.first { it.label == "Gross margin" }.values)
        assertEquals(listOf("32.0%", "31.3%"), table.rows.first { it.label == "Operating margin" }.values)
    }

    @Test
    fun `legacy fraction margins are read on the report's one scale`() {
        val rows = listOf(
            year(2026, 431.5e9, 0.320, 120.3e9, 94.2e9, 61.0e9, 14.61e9, gross = 0.472, net = 118.4e9),
            year(2025, 416.2e9, 0.313, 98.8e9, 98.7e9, 55.4e9, 14.84e9, gross = 0.469, net = 112.0e9),
        )
        val tile = filingsKpis(filingsFigures(rows)!!)[2]
        assertEquals("32.0%", tile.value)
        assertEquals("+0.7 points", tile.delta)
    }

    @Test
    fun `copy figures as table pastes plain numbers with the unit in the label`() {
        val rows = listOf(
            year(2026, 431.5e9, 32.0, 120.3e9, 94.2e9, 61.0e9, 14_610_000_000.0, gross = 47.2, net = 118.4e9),
            year(2025, 416.2e9, 31.3, null, 98.7e9, 55.4e9, 14_840_000_000.0, gross = 46.9, net = 112.0e9),
        )
        val lines = filingsTsv(filingsFigures(rows)!!).split("\n").map { it.split("\t") }
        assertEquals(listOf("Number", "2026", "2025"), lines[0])
        assertEquals(listOf("Sales (USD bn)", "431.50", "416.20"), lines[1])
        assertEquals(listOf("Operating margin (%)", "32.0", "31.3"), lines[3])
        // A value the filing did not give is an empty cell; a negative is an ASCII minus with no grouping.
        assertEquals(listOf("Free cash flow (USD bn)", "120.30", ""), lines[5])
        assertEquals(listOf("Net cash (debt) (USD bn)", "-33.20", "-43.30"), lines[7])
        assertEquals(listOf("Shares outstanding (millions)", "14610.0", "14840.0"), lines[8])
        assertFalse(lines.flatten().any { it.contains(Fmt.MINUS) || it.contains('$') || it.contains(',') })
    }

    @Test
    fun `net cash below zero reads as net debt with the absolute amount`() {
        val debt = filingsFigures(listOf(year(2026, 100.0, null, null, 43.2e9, 10.0, null), year(2025, 90.0, null, null, 53.3e9, 10.0, null)))!!
        // Debt 43.2B, cash 10: the tile names net debt and both years read as positive amounts.
        val tile = filingsKpis(debt)[4]
        assertTrue(tile.label, tile.label.startsWith("Net debt"))
        assertFalse(tile.value.contains(Fmt.MINUS))
        assertFalse(tile.reference.orEmpty().contains(Fmt.MINUS))
        assertEquals("Net debt", filingsSource(debt, 4).metric)
        // A prior year on the other side of zero is named.
        val flip = filingsFigures(listOf(year(2026, 110.0, 32.0, 22.0, 30.0, 50.0, 95.0), year(2025, 100.0, 30.0, 25.0, 40.0, 30.0, 100.0)))!!
        assertTrue(filingsKpis(flip)[4].label.startsWith("Net cash"))
        assertTrue(filingsKpis(flip)[4].reference!!.startsWith("vs net debt of "))
    }

    @Test
    fun `missing inputs read as words, never as zero`() {
        val f = filingsFigures(listOf(year(2026, null, null, null, null, null, null)))!!
        assertNull(f.priorPeriod)
        val kpis = filingsKpis(f)
        assertEquals(Fmt.NOT_DISCLOSED, kpis[0].value)
        assertEquals(Fmt.NOT_COMPUTED, kpis[1].value)
        assertNull(filingsFigures(emptyList()))
    }

    @Test
    fun `the table shows at most four years, newest first, with the latest as subject`() {
        val rows = (2022..2026).map { year(it, 100.0 + it, 30.0, 20.0, 10.0, 20.0, 100.0) }
        val table = filingsTable(filingsFigures(rows)!!)
        // Newest first: the subject column sits beside the labels, in view at 360 dp without scrolling.
        assertEquals(listOf("2026", "2025", "2024", "2023"), table.columns.map { it.period })
        assertTrue(table.columns.first().subject)
        assertEquals(1, table.columns.count { it.subject })
        assertTrue(table.toTsv().startsWith("Number\t2026"))
    }

    @Test
    fun `share counts read in the table's compact scale`() {
        assertEquals("15.55B", compactShares(15_550_000_000.0))
        assertEquals("742.3M", compactShares(742_300_000.0))
        assertEquals("98,000", compactShares(98_000.0))
        assertEquals(Fmt.NOT_DISCLOSED, compactShares(null))
    }

    @Test
    fun `since the last report maps up to three changes and dates both views`() {
        val changes = listOf("up", "down", "mixed", "watch").map { DeepDiveTopChangeView("t-$it", it, "high", "why", "matters $it") }
        val withChange = summary.copy(changeSummary = DeepDiveChangeSummaryView("before", "after", changes))
        val model = sinceLastReportModel(withChange, nameNotes(detail.copy(summary = withChange)), fmt, ZoneOffset.UTC)!!
        assertEquals(3, model.changes.size)
        assertEquals(listOf(true, false, null), model.changes.map { it.up })
        assertEquals("2026 · 2 Nov", model.currentFiling)
        // FY2025 (5 Nov 2025) is outside the server's 120-day comparison window: the server did not compare with
        // it, so the line names no report of yours.
        assertEquals("Previous Deep Dive", model.previousFiling)
        assertNull(sinceLastReportModel(summary, emptyList(), fmt, ZoneOffset.UTC))
    }

    @Test
    fun `the previous line names your newest earlier report only inside the comparison window and with a period`() {
        val changes = listOf(DeepDiveTopChangeView("t", "up", "high", "why", "matters"))
        val withChange = summary.copy(changeSummary = DeepDiveChangeSummaryView("before", "after", changes))
        val q3 = ReportHistoryItem("rq3", "j3", "deep_dive", "AAPL", "2026-08-01T13:00:00Z")
        val dated = detail.copy(
            summary = withChange,
            reports = reports + q3,
            notesTrail = trail + NoteTrailEntry("rq3", "AAPL", "q3 note", "2026-08-02T00:00:00Z", "Q3 FY26", null),
        )
        assertEquals("Q3 2026 · 1 Aug", sinceLastReportModel(withChange, nameNotes(dated), fmt, ZoneOffset.UTC)!!.previousFiling)
        // The same report without a known period: no date alone.
        val undated = dated.copy(notesTrail = trail)
        assertEquals("Previous Deep Dive", sinceLastReportModel(withChange, nameNotes(undated), fmt, ZoneOffset.UTC)!!.previousFiling)
    }

    @Test
    fun `a note on a report missing from the history still opens it, never builds`() {
        val onlyNote = NameDetailView(
            "AAPL", null, null, null,
            listOf(NoteTrailEntry("r-note", "AAPL", "kept", "2026-11-10T00:00:00Z", "FY2026", null)), emptyList(), emptyList(),
        )
        assertEquals(NameReportAction.Open("r-note"), nameReportAction(onlyNote))
    }

    @Test
    fun `pager position and neighbours follow the board order`() {
        val order = listOf("MSFT", "AAPL", "NVDA")
        assertEquals(NamePager(2, 3), namePagerOf(order, "aapl"))
        assertEquals("MSFT" to "NVDA", nameNeighbours(order, "AAPL"))
        assertEquals(null to "AAPL", nameNeighbours(order, "MSFT"))
        assertNull(namePagerOf(order, "JPM"))
        assertNull(namePagerOf(listOf("AAPL"), "AAPL"))
    }

    @Test
    fun `reports are this ticker's Deep Dives only`() {
        val mixed = reports + listOf(
            ReportHistoryItem("rpulse", "j5", "market_pulse", "AAPL", "2026-11-24T13:00:00Z"),
            ReportHistoryItem("rnone", "j6", "deep_dive", null, "2026-11-24T13:00:00Z"),
        )
        assertEquals(listOf("r2024", "r2026", "r2025"), deepDivesOf(mixed, "aapl").map { it.reportId })
        val noSummary = detail.copy(summary = null, reports = mixed)
        assertEquals("r2026", currentReportId(noSummary))
    }

    @Test
    fun `like-for-like pairs read the filing kind from the period`() {
        assertEquals("annual", filingKindOf("FY2026"))
        assertEquals("quarterly", filingKindOf("Q3 FY25"))
        // Fmt.period's quarterly form (2.4), the shape the data layer writes.
        assertEquals("quarterly", filingKindOf("Q1 FY26"))
        assertEquals(null, filingKindOf(null))
        assertTrue(sameReportKind("annual", "annual"))
        assertTrue(sameReportKind(null, "quarterly"))
        assertFalse(sameReportKind("annual", "quarterly"))
    }

    @Test
    fun `without an earnings date the tile says so and no tile counts events the user cannot clear`() {
        val snapshot = ThesisMonitorSnapshotView(
            ticker = "AAPL", state = "intact", reason = "Holds.", score = 0.78, reportId = "r2026",
            materialEventsCount = 1, unreviewedEventsCount = 0, freshnessState = "current", updatedAt = "2026-11-25T14:00:00Z",
        )
        val tiles = monitorTiles(detail.copy(snapshot = snapshot), 0L, Instant.parse("2026-11-25T15:00:00Z"), fmt, ZoneOffset.UTC, CompanyScore.TooFewNumbers)
        assertEquals(listOf("Score", "How recent", "Alerts on this company", "Next results"), tiles.map { it.first.label })
        assertEquals("Not available yet", tiles[3].first.value)
        // The age's Source line names the report it came from, not a bare period.
        assertEquals("Deep Dive on the 2026 report", tiles[1].second.form)
    }

    @Test
    fun `without a report the alert ledger tiles stay and muted alerts are not counted`() {
        fun alert(id: String, created: String, muted: String? = null) = AlertLedgerItemView(
            id = id, notificationType = "filing", category = "filing", route = "name", title = id, body = id,
            reasonCode = "filing", reasonText = id, deliveryState = "delivered", ticker = "JPM", createdAt = created,
            updatedAt = created, mutedAt = muted,
        )
        val none = NameDetailView("JPM", null, null, null, emptyList(), emptyList(), emptyList())
        val now = Instant.parse("2026-11-25T15:00:00Z")
        val visit = Instant.parse("2026-11-21T09:00:00Z").toEpochMilli()
        assertTrue(monitorTiles(none, visit, now, fmt, ZoneOffset.UTC).isEmpty())
        // The score needs no Deep Dive.
        val score = CompanyScore.Known(EightChecksView(6, 8, 2026, "USD", emptyList()))
        val alone = monitorTiles(none, visit, now, fmt, ZoneOffset.UTC, score).single().first
        assertEquals("6 of 8", alone.value)
        assertEquals("yearly report 2026", alone.reference)
        val filed = none.copy(alerts = listOf(alert("f1", "2026-11-24T08:00:00Z"), alert("f2", "2026-11-23T08:00:00Z", muted = "2026-11-24T00:00:00Z")))
        val tiles = monitorTiles(filed, visit, now, fmt, ZoneOffset.UTC)
        assertEquals(listOf("Alerts since your last visit", "Next results"), tiles.map { it.first.label })
        assertEquals("1", tiles[0].first.value)
    }

    @Test
    fun `the journal headline is a conclusion`() {
        fun entry(id: String, at: String, title: String, state: String?) = ConvictionJournalEntryView(
            id, "AAPL", "alert", "alert", id, at, title, "",
            thesisSnapshot = state?.let { ConvictionThesisSnapshotView(monitorState = it) },
        )
        val held = listOf(
            entry("j1", "2026-11-02T13:00:00Z", "Deep Dive on the FY2026 10-K", "intact"),
            entry("j2", "2026-08-01T21:00:00Z", "Thesis state confirmed Intact", "intact"),
            entry("j3", "2026-06-01T21:00:00Z", "Thesis weakened", "weakened"),
        )
        val (headline, deck) = journalConclusion(held, fmt, ZoneOffset.UTC)
        assertEquals("Holds up since 1 Aug", headline)
        assertEquals("3 entries, the latest 23 days ago.", deck)
        val plain = held.map { it.copy(thesisSnapshot = null) }
        assertEquals("Deep Dive on the FY2026 10-K" to "Latest of 3 entries since 1 Jun.", journalConclusion(plain, fmt, ZoneOffset.UTC))
    }
}
