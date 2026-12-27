package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.PeriodChoice
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.ui.shell.DeepDiveKey
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeepDivePickTest {
    private val years = listOf(PeriodChoice("2025-FY"))
    private val quarters = listOf(PeriodChoice("2026-Q1"))

    private fun choices(newest: String?, years: List<PeriodChoice> = this.years, quarters: List<PeriodChoice> = this.quarters) =
        PeriodChoices("AAPL", null, newest, years, quarters)

    @Test
    fun `it opens on the side of the newest report`() {
        assertTrue(startsOnQuarters(choices("2026-Q1")))
        assertFalse(startsOnQuarters(choices("2025-FY")))
        assertFalse(startsOnQuarters(choices("2025-FY", quarters = emptyList())))
        assertTrue(startsOnQuarters(choices(null, years = emptyList())))
    }

    @Test
    fun `what the person has opens, what is being written is shown, the rest is made`() {
        val owned = mapOf("2025-FY" to "rep-1")
        assertEquals(PickAction.Open("rep-1"), pickAction("2025-FY", "2026-Q1", owned, null))
        assertEquals(PickAction.Get("2024-FY"), pickAction("2024-FY", "2026-Q1", owned, null))
        assertEquals(PickAction.Show("2024-FY"), pickAction("2024-FY", "2026-Q1", owned, DeepDiveKey("AAPL", "2024-FY")))
        // A build without a period is one on the newest.
        assertEquals(PickAction.Show(null), pickAction("2026-Q1", "2026-Q1", owned, DeepDiveKey("AAPL")))
        assertEquals(PickAction.Open("rep-1"), pickAction("2025-FY", "2026-Q1", owned, DeepDiveKey("AAPL")))
    }
}
