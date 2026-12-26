package com.thesis.mobile.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ComparePickTest {
    private fun keys(choice: CompareChoice) = choice.picks.map { it.key }

    @Test
    fun `a column comes back as it was written, and a bare ticker is the newest year`() {
        for (key in listOf("AAPL", "BRK.B@Q", "AAPL@2024-FY", "AAPL@2026-Q2")) assertEquals(key, ComparePick.parse(key)?.key)
        assertEquals(ComparePick("AAPL"), ComparePick.parse(" aapl "))
        assertEquals(ComparePick("AAPL", quarterly = true, period = "2026-Q2"), ComparePick.parse("aapl@2026-q2"))
        assertEquals("a period this version cannot read", ComparePick("AAPL"), ComparePick.parse("AAPL@soon"))
        assertNull(ComparePick.parse(" "))
    }

    @Test
    fun `a table never puts a year beside a quarter`() {
        fun list(vararg raw: String) = ComparePick.list(raw.toList()).map { it.key }
        assertEquals(listOf("AAPL", "AAPL@2024-FY"), list("AAPL", "aapl", "MSFT@Q", "AAPL@2024-FY"))
        assertEquals(listOf("MSFT@Q"), list("MSFT@Q", "AAPL"))
        assertEquals("at most five", 5, list("A", "B", "C", "D", "E", "F").size)
        assertEquals(emptyList<String>(), list())
    }

    @Test
    fun `one company takes several periods, newest first, and keeps its last one`() {
        var c = CompareChoice.start(listOf("AAPL", "MSFT"), max = 5)
        c = c.toggle("AAPL", "2024-FY", newest = "2026-FY", max = 5).toggle("AAPL", "2025-FY", newest = "2026-FY", max = 5)
        assertEquals(listOf("AAPL", "AAPL@2025-FY", "AAPL@2024-FY", "MSFT"), keys(c))
        assertTrue("the newest is on", c.has("AAPL", "2026-FY", "2026-FY"))
        val full = c.toggle("KO", max = 5)
        assertEquals("no sixth column", full, full.toggle("PEP", max = 5))
        assertEquals("nor as another year", full, full.toggle("MSFT", "2025-FY", newest = "2026-FY", max = 5))
        c = c.toggle("AAPL", "2026-FY", newest = "2026-FY", max = 5).toggle("AAPL", "2025-FY", newest = "2026-FY", max = 5)
        assertEquals(listOf("AAPL@2024-FY", "MSFT"), keys(c))
        assertEquals("the last one stays", c, c.toggle("AAPL", "2024-FY", newest = "2026-FY", max = 5))
        assertEquals("the company's own tick takes it out", listOf("MSFT"), keys(c.toggle("AAPL", max = 5)))
    }

    @Test
    fun `a period picked by its name is the newest one once that is known`() {
        val c = CompareChoice.start(listOf("AAPL@2026-FY", "AAPL@2025-FY"), max = 5)
        assertTrue(c.has("AAPL", "2026-FY", newest = "2026-FY"))
        assertEquals(listOf("AAPL@2025-FY"), keys(c.toggle("AAPL", "2026-FY", newest = "2026-FY", max = 5)))
    }

    @Test
    fun `turning to quarters and back loses nothing`() {
        val years = CompareChoice.start(listOf("AAPL", "AAPL@2024-FY", "MSFT"), max = 5)
        val quarters = years.by(quarters = true, max = 5)
        assertEquals(listOf("AAPL@Q", "MSFT@Q"), keys(quarters))
        assertEquals(keys(years), keys(quarters.by(quarters = false, max = 5)))
        // A company added there comes along; one taken out stays out.
        val changed = quarters.toggle("MSFT", max = 5).toggle("KO", max = 5).by(quarters = false, max = 5)
        assertEquals(listOf("AAPL", "AAPL@2024-FY", "KO"), keys(changed))
        // Too many together: every company on its newest one.
        val many = CompareChoice(true, listOf("A", "B", "C").map { ComparePick(it, true) }, others = (2020..2024).map { ComparePick("A", period = "$it-FY") })
        assertEquals(listOf("A", "B", "C"), keys(many.by(quarters = false, max = 5)))
    }

    @Test
    fun `a company offers what it has numbers for, newest first`() {
        fun row(period: String) = ReportPeriod.parse(period)!!.let { FinancialHistoryRowView(period, "x", it.year, it.quarter) }
        val company = CompanyFactsView(
            "AAPL", "Apple Inc.", null, emptyList(), secUnavailable = false,
            history = (2016..2026).map { row("$it-FY") },
            quarterHistory = (2024..2026).flatMap { y -> (1..4).map { row("$y-Q$it") } },
        )
        val offered = ComparePeriods.of(company)
        assertEquals(listOf("2026-FY", "2025-FY", "2024-FY", "2023-FY", "2022-FY", "2021-FY"), offered.years)
        assertEquals("2026-Q4", offered.quarters.first())
        assertEquals("each still has the same quarter a year before", "2025-Q1", offered.quarters.last())
        assertFalse(offered.failed)
        assertTrue(ComparePeriods.of(null).of(quarterly = true).isEmpty())
    }

    @Test
    fun `quarters the SEC did not give just now are asked for again, years are there`() {
        val years = listOf(FinancialHistoryRowView("2025-FY", "annual", 2025))
        fun periods(down: Boolean) =
            ComparePeriods.of(CompanyFactsView("AAPL", "Apple Inc.", null, emptyList(), secUnavailable = down, history = years))
        assertTrue(periods(down = true).isMissing(quarterly = true))
        assertFalse(periods(down = true).isMissing(quarterly = false))
        assertFalse("asked for again", periods(down = true).isComplete)
        assertFalse("the company has only years", periods(down = false).isMissing(quarterly = true))
        assertTrue(periods(down = false).isComplete)
        assertTrue(ComparePeriods(failed = true).isMissing(quarterly = false))
    }
}
