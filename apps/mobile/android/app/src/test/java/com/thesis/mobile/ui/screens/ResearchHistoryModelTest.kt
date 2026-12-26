package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportOpens
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/** Research root and History (5.12, 5.18): stored-report lookup, suggestions, filters, day groups, compare picks. */
class ResearchHistoryModelTest {
    private val zone: ZoneId = ZoneId.of("Europe/Bucharest")
    private val now: ZonedDateTime = ZonedDateTime.of(2026, 11, 24, 9, 0, 0, 0, zone)
    private val fmt = Fmt(Clock.fixed(now.toInstant(), zone), zone, is24h = true)

    private fun dd(id: String, ticker: String, at: String) = ReportHistoryItem(id, "job-$id", TYPE_DEEP_DIVE, ticker, at)
    private fun pulse(id: String, at: String) = ReportHistoryItem(id, "job-$id", "pulse", null, at)

    private val history = listOf(
        dd("r1", "AAPL", "2026-11-24T06:00:00Z"),
        dd("r2", "AAPL", "2025-11-20T06:00:00Z"),
        dd("r3", "MSFT", "2026-11-23T10:00:00Z"),
        pulse("p1", "2026-11-24T05:00:00Z"),
        dd("r4", "AAPL", "2026-08-01T06:00:00Z"),
    )
    private val periods = mapOf("r1" to "2026-FY", "r2" to "2025-FY", "r3" to "2026-FY", "r4" to "2026-Q3")

    @Test
    fun storedReportIsTheNewestDeepDiveForTheTicker() {
        assertEquals("r1", storedReportFor("aapl", history)?.reportId)
        assertNull(storedReportFor("NVDA", history))
        assertNull(storedReportFor("", history))
    }

    @Test
    fun suggestionsPutYourNamesFirstAndDropAnExactPick() {
        val server = listOf(TickerSearchItem("AAPL", "Apple Inc.", "NASDAQ"), TickerSearchItem("AAP", "Advance Auto Parts", "NYSE"))
        val s = tickerSuggestions("aa", server, watchlist = listOf("AAPL"), companyNames = mapOf("AAPL" to "Apple Inc."))
        assertEquals(listOf("AAPL", "AAP"), s.map { it.ticker })
        assertTrue(s.first().inYourNames)
        assertTrue(tickerSuggestions("AAPL", emptyList(), listOf("AAPL"), emptyMap()).isEmpty())
        assertTrue(tickerSuggestions(" ", server, emptyList(), emptyMap()).isEmpty())
        // The server list may be from an earlier query: it is filtered by the current one too.
        val stale = listOf(TickerSearchItem("MSFT", "Microsoft Corp.", "NASDAQ"), TickerSearchItem("AMD", "Advanced Micro Devices", "NASDAQ"))
        assertEquals(listOf("AMD"), tickerSuggestions("am", stale, emptyList(), emptyMap()).map { it.ticker })
        assertEquals(listOf("MSFT"), tickerSuggestions("soft", stale, emptyList(), emptyMap()).map { it.ticker })
    }

    @Test
    fun theDeepDiveOnTheNewestPeriodIsOpenedNotTheOneMadeLast() {
        // The person got Q3 2026 first and the older year 2025 after it.
        val made = listOf(dd("q3", "AAPL", "2026-11-01T06:00:00Z"), dd("fy25", "AAPL", "2026-11-20T06:00:00Z"))
        val of = mapOf("q3" to "2026-Q3", "fy25" to "2025-FY")
        assertEquals("q3", storedReportFor("AAPL", made, of)?.reportId)
        assertEquals("the full year says more than its last quarter", "fy", storedReportFor("AAPL", listOf(dd("fy", "AAPL", "2026-01-01T06:00:00Z"), dd("q4", "AAPL", "2026-02-01T06:00:00Z")), mapOf("fy" to "2025-FY", "q4" to "2025-Q4"))?.reportId)
    }

    @Test
    fun deepDivesFilterByYearAndQuarter() {
        assertEquals(listOf(2026, 2025), historyYears(history, periods))
        assertEquals(listOf(YearPart(null), YearPart(3)), historyParts(history, periods))
        fun ids(year: Int?, part: YearPart?) = ofPeriod(history, periods, year, part).map { it.reportId }
        assertEquals("no choice hides nothing", history.map { it.reportId }, ids(null, null))
        assertEquals(listOf("r1", "r3", "r4"), ids(2026, null))
        assertEquals(listOf("r1", "r2", "r3"), ids(null, YearPart(null)))
        assertEquals(listOf("r4"), ids(2026, YearPart(3)))
        assertEquals(emptyList<String>(), ids(2025, YearPart(3)))
    }

    @Test
    fun yourDeepDivesListsEveryPeriodOfACompany() {
        assertEquals(listOf("r1", "p1", "r3", "r4", "r2"), recentRows(history, null, periods).map { it.reportId })
        // Continue reading holds r1: only that Deep Dive leaves the list.
        assertEquals(listOf("p1", "r3", "r4", "r2"), recentRows(history, "r1", periods).map { it.reportId })
        // Also when the list holds another copy of that filing, kept for its note.
        val copy = history.map { if (it.reportId == "r1") it.copy(reportId = "r1n") else it }
        assertEquals(listOf("p1", "r3", "r4", "r2"), recentRows(copy, "r1", periods + ("r1n" to "2026-FY"), all = history + copy).map { it.reportId })
    }

    @Test
    fun filtersMatchTypeNotesAndCompanyNewestFirst() {
        val noted = setOf("r2")
        assertEquals(listOf("r1", "p1", "r3", "r4", "r2"), filterHistory(history, HistoryFilter.All, "", noted, emptyMap()).map { it.reportId })
        assertEquals(listOf("r2"), filterHistory(history, HistoryFilter.WithNotes, "", noted, emptyMap()).map { it.reportId })
        assertEquals(
            listOf("r3"),
            filterHistory(history, HistoryFilter.DeepDives, "micro", noted, mapOf("MSFT" to "Microsoft")).map { it.reportId },
        )
    }

    @Test
    fun daysGroupNewestFirstWithTodayAndYesterdayLabels() {
        val days = historyDays(filterHistory(history, HistoryFilter.All, "", emptySet(), emptyMap()), zone)
        assertEquals(LocalDate.of(2026, 11, 24), days[0].date)
        assertEquals(listOf("r1", "p1"), days[0].items.map { it.reportId })
        val today = now.toLocalDate()
        assertEquals(ResearchCopy.TODAY, dayLabel(days[0].date, today, fmt))
        assertEquals(ResearchCopy.YESTERDAY, dayLabel(days[1].date, today, fmt))
        assertEquals(fmt.marketDate(LocalDate.of(2026, 8, 1)), dayLabel(LocalDate.of(2026, 8, 1), today, fmt))
    }

    @Test
    fun historyOrdersAndGroupsByTheLastOpen() {
        // Phone test RS-01: r3, built yesterday and opened just now, is listed first under today.
        val opens = mapOf("r3" to now.minusMinutes(2).toInstant().toEpochMilli())
        val openedAt = { item: ReportHistoryItem -> openedAtOf(item, opens, null) }
        val listed = filterHistory(history, HistoryFilter.All, "", emptySet(), emptyMap(), openedAt)
        assertEquals(listOf("r3", "r1", "p1", "r4", "r2"), listed.map { it.reportId })
        val days = historyDays(listed, zone, openedAt)
        assertEquals(LocalDate.of(2026, 11, 24), days[0].date)
        assertEquals(listOf("r3", "r1", "p1"), days[0].items.map { it.reportId })
    }

    @Test
    fun historyListsOneRowPerFiling() {
        // Phone test RS-07: a stored report reused twice came back as two rows of one filing.
        val copy = dd("r1b", "AAPL", "2026-11-24T03:00:00Z")
        val both = history + copy
        val withCopy = periods + ("r1b" to "2026-FY")
        assertEquals(setOf("r1", "r2", "r3", "r4"), historyRows(both, withCopy, emptySet()).map { it.reportId }.toSet())
        // The copy with a note is kept, else the newest opened.
        assertTrue(historyRows(both, withCopy, setOf("r1b")).any { it.reportId == "r1b" })
        val opens = mapOf("r1b" to now.minusMinutes(1).toInstant().toEpochMilli())
        assertTrue(historyRows(both, withCopy, emptySet()) { item -> openedAtOf(item, opens, null) }.any { it.reportId == "r1b" })
        // A report whose period is not known yet stays listed.
        assertEquals(5, historyRows(both, periods, emptySet()).size)
        // An older noted copy stays the row, but a newer copy opened just now dates it today (RS-01).
        val noted = dd("r1a", "AAPL", "2026-11-20T06:00:00Z")
        val withNoted = history + noted
        val notedPeriods = periods + ("r1a" to "2026-FY")
        val justNow = now.minusMinutes(1).toInstant()
        val own = { item: ReportHistoryItem -> openedAtOf(item, mapOf("r1" to justNow.toEpochMilli()), null) }
        val rows = historyRows(withNoted, notedPeriods, setOf("r1a"), own)
        assertTrue(rows.any { it.reportId == "r1a" } && rows.none { it.reportId == "r1" })
        val rowOpenedAt = filingOpenedAt(withNoted, notedPeriods, own)
        assertEquals(justNow, rowOpenedAt(noted))
        val firstDay = historyDays(rows, zone, rowOpenedAt).first()
        assertEquals(now.toLocalDate(), firstDay.date)
        assertEquals("r1a", firstDay.items.first().reportId)
    }

    @Test
    fun compareShowsOnlyWhenAPairCanRun() {
        assertTrue(hasComparablePair(history, periods))
        // Two copies of one filing, and another company: no pair can run.
        val copies = listOf(history[0], dd("r1b", "AAPL", "2026-11-20T06:00:00Z"), history[2])
        assertFalse(hasComparablePair(copies, periods + ("r1b" to "2026-FY")))
        assertFalse(hasComparablePair(listOf(history[0], history[4]), periods))
    }

    @Test
    fun compareModeAllowsOnlyLikeForLikeFilingsOfOneCompany() {
        val r1 = history[0]
        val r2 = history[1]
        val r3 = history[2]
        val p1 = history[3]
        val r4 = history[4]
        assertEquals(ResearchCopy.WHY_PULSE, historyPickBlock(p1, emptyList(), periods))
        assertNull(historyPickBlock(r1, emptyList(), periods))
        assertEquals(ResearchCopy.WHY_OTHER_COMPANY, historyPickBlock(r3, listOf(r1), periods))
        assertEquals(ResearchCopy.WHY_NOT_LIKE, historyPickBlock(r4, listOf(r1), periods))
        assertNull(historyPickBlock(r2, listOf(r1), periods))
        // The same period: worded on the period, since the History period is not yet each report's own filing.
        val r1b = dd("r1b", "AAPL", "2026-11-20T06:00:00Z")
        assertEquals(ResearchCopy.whySamePeriod(annual = true), historyPickBlock(r1b, listOf(r1), periods + ("r1b" to "2026-FY")))
        assertEquals(ResearchCopy.WHY_TWO_PICKED, historyPickBlock(r4, listOf(r1, r2), periods))
        // A picked row can always be unpicked.
        assertNull(historyPickBlock(r1, listOf(r1, r2), periods))
        // A report whose filing is unknown cannot be picked.
        val unknown = dd("r9", "AAPL", "2026-01-01T00:00:00Z")
        assertEquals(ResearchCopy.WHY_UNKNOWN_FILING, historyPickBlock(unknown, emptyList(), periods))
    }

    @Test
    fun orderedPairPutsTheOlderFilingFirst() {
        val pair = orderedPair(listOf(history[0], history[1]), periods)
        assertEquals("r2" to "r1", pair?.let { it.first.reportId to it.second.reportId })
        assertNull(orderedPair(listOf(history[0], history[2]), periods))
        assertNull(orderedPair(listOf(history[0], history[4]), periods))
        assertNull(orderedPair(listOf(history[0]), periods))
    }

    @Test
    fun recentRowsLeaveOutTheReportContinueReadingOffers() {
        assertEquals(listOf("r1", "p1", "r3"), recentRows(history, null).map { it.reportId })
        // r1 is in Continue reading: the other AAPL builds stay in History.
        assertEquals(listOf("p1", "r3"), recentRows(history, "r1").map { it.reportId })
    }

    @Test
    fun recentRowsListACompanysReportOnce() {
        // Phone re-test R-3: two AAPL builds the same day were listed twice; the newest open stands for the company.
        val twice = listOf(dd("a", "AAPL", "2026-11-24T17:55:00Z"), dd("b", "aapl ", "2026-11-24T14:50:00Z"), pulse("p", "2026-11-24T05:00:00Z"))
        assertEquals(listOf("a", "p"), recentRows(twice, null).map { it.reportId })
        // Pulse briefs carry no ticker: each stays its own row.
        val pulses = listOf(pulse("p1", "2026-11-24T05:00:00Z"), pulse("p2", "2026-11-23T05:00:00Z"))
        assertEquals(listOf("p1", "p2"), recentRows(pulses, null).map { it.reportId })
    }

    @Test
    fun historyMetaCountsReportsAndPulseBriefsApart() {
        // The time keeps together: no break inside "2 h ago" at 2.0x.
        assertEquals("9 Deep Dives · 2 Morning markets issues · latest 2\u00A0h\u00A0ago", ResearchCopy.historyMeta(9, 2, "2 h ago"))
        assertEquals("1 Deep Dive", ResearchCopy.historyMeta(1, 0, null))
        assertEquals("1 Morning markets issue", ResearchCopy.historyMeta(0, 1, null))
    }

    // ---- last opened (phone test D-09, D-12) ----------------------------------------------------------------------

    @Test
    fun openedTimeIsTheLastOpenNotTheBuild() {
        val r1 = history.first { it.reportId == "r1" }
        val r3 = history.first { it.reportId == "r3" }
        val justNow = now.minusMinutes(2).toInstant().toEpochMilli()
        val opens = mapOf("r3" to justNow)
        // Opened 2 minutes ago, built yesterday: "2 min ago", not "yesterday".
        assertEquals("2 min ago", fmt.relative(openedAtOf(r3, opens, null)!!))
        // Never opened here: its build time.
        assertEquals("1 h ago", fmt.relative(openedAtOf(r1, opens, null)!!))
        // The Continue reading item counts as an open of its report only.
        val viewed = LastViewedReport("r1", "AAPL", "DEEP_DIVE", null, now.minusMinutes(13).toInstant().toEpochMilli())
        assertEquals("13 min ago", fmt.relative(openedAtOf(r1, opens, viewed)!!))
        assertEquals("2 min ago", fmt.relative(openedAtOf(r3, opens, viewed)!!))
        // Rows follow the opens: r3, just opened, comes first.
        val openedAt = { item: ReportHistoryItem -> openedAtOf(item, opens, null) }
        assertEquals(listOf("r3", "r1", "p1"), recentRows(history, null, openedAt = openedAt).map { it.reportId })
    }

    @Test
    fun reportOpensRoundTripAndKeepTheNewest() {
        var opens = emptyMap<String, Long>()
        for (i in 1..(ReportOpens.MAX + 5)) opens = ReportOpens.record(opens, "r$i", i.toLong())
        assertEquals(ReportOpens.MAX, opens.size)
        assertNull(opens["r1"])
        assertEquals((ReportOpens.MAX + 5).toLong(), opens["r${ReportOpens.MAX + 5}"])
        assertEquals(opens, ReportOpens.decode(ReportOpens.encode(opens)))
        assertEquals(opens, ReportOpens.record(opens, "  ", 99L))
        assertTrue(ReportOpens.decode(null).isEmpty())
        assertTrue(ReportOpens.decode("not json").isEmpty())
        assertEquals(mapOf("a" to 5L), ReportOpens.decode("""{"a":5,"b":0,"c":"x"}"""))
    }
}
