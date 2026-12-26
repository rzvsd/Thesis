package com.thesis.mobile.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReportPeriodsTest {

    private fun dive(id: String, period: String?, made: String, current: Boolean = true, ticker: String = "AAPL") =
        ReportHistoryItem(id, "job-$id", "deep_dive", ticker, made, period, current)

    @Test
    fun `reads a label and nothing else`() {
        assertEquals(ReportPeriod(2025, null), ReportPeriod.parse(" 2025-fy "))
        assertEquals(ReportPeriod(2026, 2), ReportPeriod.parse("2026-Q2"))
        for (bad in listOf(null, "", "2025", "FY2025", "2026-Q5", "2026-Q2x")) assertNull(bad, ReportPeriod.parse(bad))
        assertEquals("a year ends with its fourth quarter", ReportPeriod(2025, 4).rank, ReportPeriod(2025, null).rank)
        assertTrue(ReportPeriod(2026, 1).rank > ReportPeriod(2025, null).rank)
    }

    @Test
    fun `reads the periods and drops what cannot be asked for`() {
        val choices = PeriodChoicesParser.parse(
            JSONObject(
                """{"data":{"ticker":"aapl","company":"Apple Inc.","newest":"2026-Q1","sec_unavailable":false,
                "years":[{"period":"2025-FY","fiscal_year":2025,"fiscal_quarter":null,"period_start":"2024-09-29",
                  "period_end":"2025-09-27","filed":"2025-10-31"},{"period":"soon"}],
                "quarters":[{"period":"2026-Q1","fiscal_year":2026,"fiscal_quarter":1,"period_start":null,"period_end":"2025-12-27"}]}}""",
            ),
        )!!
        assertEquals("AAPL", choices.ticker)
        assertEquals("2026-Q1", choices.newest)
        assertEquals(listOf(PeriodChoice("2025-FY", "2024-09-29", "2025-09-27", "2025-10-31")), choices.years)
        assertEquals(listOf(PeriodChoice("2026-Q1", null, "2025-12-27", null)), choices.quarters)
        val none = PeriodChoicesParser.parse(JSONObject("""{"data":{"ticker":"X","company":null,"newest":null,"years":[],"quarters":[]}}"""))!!
        assertTrue(none.isEmpty)
        assertNull(none.newest)
        assertNull(PeriodChoicesParser.parse(JSONObject("{}")))
    }

    @Test
    fun `a period is owned by the last Deep Dive made on it`() {
        val history = listOf(
            dive("new", "2025-FY", "2026-12-20T10:00:00Z"),
            dive("old", "2025-FY", "2026-11-20T10:00:00Z"),
            dive("ko", "2024-FY", "2026-11-20T10:00:00Z", ticker = "KO"),
            dive("unknown", null, "2026-12-20T10:00:00Z"),
            dive("pulse", "2023-FY", "2026-12-20T10:00:00Z").copy(type = "market_pulse"),
        )
        assertEquals(mapOf("2025-FY" to "new"), history.ownedPeriods("aapl"))
    }

    @Test
    fun `a quarter made before quarters had numbers is not owned`() {
        val history = listOf(
            dive("before", "2026-Q2", "2026-12-26T19:59:59Z"),
            dive("after", "2026-Q3", "2026-12-26T20:00:00+00:00"),
        )
        assertEquals(mapOf("2026-Q3" to "after"), history.ownedPeriods("AAPL"))
    }

    @Test
    fun `a Deep Dive on an older period made today is not the newest one`() {
        val newest = dive("q3", "2026-Q3", "2026-11-01T00:00:00Z")
        val older = dive("2024", "2024-FY", "2026-12-28T00:00:00Z", current = false)
        assertEquals("q3", listOf(older, newest).newestDeepDive("AAPL")?.reportId)
        // Both current: the later period, then the later day.
        assertEquals("q3", listOf(newest, dive("fy", "2025-FY", "2026-12-28T00:00:00Z")).newestDeepDive("AAPL")?.reportId)
        assertEquals("again", listOf(newest, dive("again", "2026-Q3", "2026-12-28T00:00:00Z")).newestDeepDive("AAPL")?.reportId)
        assertEquals("the only one there is", "2024", listOf(older).newestDeepDive("AAPL")?.reportId)
        assertNull(listOf(newest).newestDeepDive("MSFT"))
        val fourth = listOf(dive("q4", "2025-Q4", "2026-12-28T00:00:00Z"), dive("fy", "2025-FY", "2026-12-20T00:00:00Z"))
        assertEquals("a year says more than its own fourth quarter", "fy", fourth.newestDeepDive("AAPL")?.reportId)
    }
}
