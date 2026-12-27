package com.thesis.mobile.offline

import com.thesis.mobile.model.ReportHistoryItem
import org.junit.Assert.assertEquals
import org.junit.Test

class SavedListsTest {
    @Test
    fun `the lists come back as they were`() {
        val reports = listOf(
            ReportHistoryItem("r1", "j1", "deep_dive", "BRK.B", "2026-12-01T00:00:00Z", "2025-FY", isCurrent = false),
            ReportHistoryItem("r2", "j2", "market_pulse", null, "2026-12-02T00:00:00Z")
        )
        assertEquals(reports, SavedLists.decodeReports(SavedLists.encodeReports(reports)))
        assertEquals(listOf("AAPL", "BRK.B"), SavedLists.decodeCompanies(SavedLists.encodeCompanies(listOf("AAPL", "BRK.B"))))
    }

    @Test
    fun `nothing saved or an unreadable text is an empty list`() {
        assertEquals(emptyList<ReportHistoryItem>(), SavedLists.decodeReports(null))
        assertEquals(emptyList<String>(), SavedLists.decodeCompanies("{"))
    }
}
