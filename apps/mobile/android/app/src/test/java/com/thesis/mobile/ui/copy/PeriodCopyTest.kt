package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.PeriodChoice
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PeriodCopyTest {

    @Test
    fun `a quarter shows its calendar months, whatever days it ends on`() {
        // Apple's first quarter of 2026, a retailer's, and one that ends in the first days of January.
        assertEquals("Oct to Dec 2025", PeriodCopy.months("2025-09-28", "2025-12-27"))
        assertEquals("Nov 2025 to Jan 2026", PeriodCopy.months("2025-11-02", "2026-01-31"))
        assertEquals("Oct to Dec 2025", PeriodCopy.months("2025-09-29", "2026-01-03"))
        assertEquals("Dec 2025 to Feb 2026", PeriodCopy.months("2025-12-01", "2026-02-28"))
        assertEquals("Jan to Dec 2025", PeriodCopy.months("2025-01-01", "2025-12-31"))
        assertEquals("until Sep 2020", PeriodCopy.months(null, "2020-09-26"))
        assertNull(PeriodCopy.months("2025-01-01", null))
        assertNull(PeriodCopy.months("2025-01-01", "soon"))
    }

    @Test
    fun `the caption starts with a capital, or is left out`() {
        val choice = PeriodChoice("2026-Q1", "2025-09-28", "2025-12-27")
        assertEquals("Oct to Dec 2025", PeriodCopy.caption(choice))
        assertEquals("Until Dec 2025", PeriodCopy.caption(choice.copy(start = null)))
        assertNull(PeriodCopy.caption(PeriodChoice("2026-Q1")))
    }

    @Test
    fun `the button names the period`() {
        assertEquals("Get the Deep Dive on 2025", PeriodCopy.get("2025-FY"))
        assertEquals("Get the Deep Dive on Q2 2026", PeriodCopy.get("2026-Q2"))
    }

    @Test
    fun `the offer promises one period and no more`() {
        val terms = DeepDiveOfferCopy.terms("Apple", "2025-FY")
        assertEquals("You pay once, for this Deep Dive on Apple 2025. It isn’t a subscription.", terms.first())
        assertTrue(terms.any { it.startsWith("It opens 2025 only.") })
        assertEquals("Pay once for 2025, no subscription", DeepDiveOfferCopy.payOnce("2025-FY"))
        assertEquals("Deep Dive · Apple Q2 2026", DeepDiveOfferCopy.eyebrow("Apple", "2026-Q2"))
        // Without a period, as an older purchase: the newest one, and nothing that comes later.
        val newest = DeepDiveOfferCopy.terms("Apple")
        assertTrue(newest.any { it.contains("newest report") && it.contains("new purchase") })
        assertFalse(newest.any { it.contains("only.") })
    }
}
