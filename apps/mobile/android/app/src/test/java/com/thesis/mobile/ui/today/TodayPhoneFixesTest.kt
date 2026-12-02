package com.thesis.mobile.ui.today

import org.junit.Assert.assertEquals
import org.junit.Test

/** Smaller Today issues from the 2 Dec phone test. */
class TodayPhoneFixesTest {
    @Test
    fun `a name line never repeats its ticker`() {
        assertEquals("AAPL thesis: execution held", PulseText.tickerLine("AAPL", "AAPL thesis: execution held"))
        assertEquals("AAPL: revenue grew 8%", PulseText.tickerLine("AAPL", "revenue grew 8%"))
        // A word that only starts with the ticker letters is not the ticker.
        assertEquals("META: Metadata costs rose", PulseText.tickerLine("META", "Metadata costs rose"))
    }

    @Test
    fun `pipeline jargon about headlines reads as plain words`() {
        assertEquals(
            "No news headlines came in for this issue.",
            PulseText.clean("No bounded context headlines were available for this cycle."),
        )
    }
}
