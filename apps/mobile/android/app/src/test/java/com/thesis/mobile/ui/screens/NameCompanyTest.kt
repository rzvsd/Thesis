package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyKeyNumbersView
import com.thesis.mobile.model.CompanyQuarterView
import com.thesis.mobile.model.CompanyYearView
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.companyNoteKey
import java.time.LocalDate
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NameCompanyTest {

    private val day: (LocalDate) -> String = { it.toString() }
    private val y2024 = CompanyYearView(2024, "2024-12-31", revenue = 80e9, netIncome = 8e9, operatingIncome = 16e9)
    private val y2025 = CompanyYearView(
        2025, "2025-12-31", revenue = 100e9, netIncome = 10e9, operatingIncome = 25e9, freeCashFlow = 9e9, cash = 5e9, epsDiluted = 4.2,
    )

    private fun values(numbers: CompanyKeyNumbersView) = companyKpis(numbers, day).associate { it.first.label to it.first.value }

    @Test
    fun `the tiles read the latest year against the one before`() {
        val tiles = companyKpis(CompanyKeyNumbersView("USD", listOf(y2024, y2025), null), day)
        val (revenue, growth, _, margin) = tiles.map { it.first }
        assertEquals("$100B", revenue.value)
        assertEquals("vs $80.0B in FY2024", revenue.reference)
        assertEquals("+25.0%", growth.value)
        assertEquals("25.0%", margin.value)
        assertEquals("FY2025 · year to 2025-12-31", tiles.first().second.period)
    }

    @Test
    fun `a missing year is never bridged and a missing figure says so`() {
        val gap = values(CompanyKeyNumbersView("USD", listOf(y2024.copy(fiscalYear = 2022), y2025.copy(cash = null)), null))
        assertEquals("Not available yet", gap["Sales growth, FY2025"])
        assertEquals("Not reported", gap["Cash, FY2025"])
    }

    @Test
    fun `a figure that is missing is not compared with a year`() {
        val tiles = companyKpis(CompanyKeyNumbersView("USD", listOf(y2024.copy(operatingIncome = null), y2025.copy(revenue = null)), null), day)
            .associate { it.first.label to it.first.reference }
        assertNull(tiles["Sales growth, FY2025"])
        assertNull(tiles["Operating margin, FY2025"])
        assertEquals("vs $8.00B in FY2024", tiles["Profit, FY2025"])
    }

    @Test
    fun `growth from a loss or from nothing has no percent`() {
        assertNull(growthOf(5.0, 0.0))
        assertNull(growthOf(5.0, -2.0))
        assertNull(growthOf(null, 2.0))
    }

    @Test
    fun `figures keep the company's own currency`() {
        assertEquals("€100B", values(CompanyKeyNumbersView("EUR", listOf(y2025), null))["Sales, FY2025"])
    }

    @Test
    fun `the quarter reads as one sentence with what it has`() {
        val quarter = CompanyQuarterView("2026-09-30", 27e9, 30e9, 3e9, 2e9)
        assertEquals(
            "Quarter to 2026-09-30: sales $27.0B, down 10.0% in a year; profit $3.00B.",
            quarterLine(quarter, "USD", day),
        )
        assertNull(quarterLine(quarter.copy(revenue = null, netIncome = null), "USD", day))
    }

    @Test
    fun `a company without a report has one note to write, and it never reads as a report`() {
        val empty = NameDetailView("JPM", null, null, null, emptyList(), emptyList(), emptyList())
        assertEquals(listOf(companyNoteKey("JPM")), nameNotes(empty).map { it.reportId })
        assertTrue(nameNotes(empty).single().onCompany)

        val written = empty.copy(notesTrail = listOf(NoteTrailEntry(companyNoteKey("JPM"), "JPM", "Watch deposits", "2026-12-20T10:00:00Z", null, null)))
        assertEquals("Watch deposits", nameNotes(written).single().text)
        assertNull(currentReportId(written))
        assertEquals(NameReportAction.Build, nameReportAction(written))

        val withReport = written.copy(reports = listOf(ReportHistoryItem("r1", "j1", "deep_dive", "JPM", "2026-12-21T10:00:00Z")))
        assertEquals(listOf("r1", companyNoteKey("JPM")), nameNotes(withReport).map { it.reportId })
    }

    @Test
    fun `the export names a company note as one`() {
        val note = NoteTrailEntry(companyNoteKey("JPM"), "JPM", "Watch deposits", "2026-12-20T10:00:00Z", null, null)
        assertTrue(NotesMarkdown.build(listOf(note), LocalDate.of(2026, 12, 22), ZoneOffset.UTC).contains("### Why this company? · 20 Dec 2026"))
    }
}
