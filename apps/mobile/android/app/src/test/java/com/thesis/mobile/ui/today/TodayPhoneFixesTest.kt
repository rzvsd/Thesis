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
        // An ordinary word spelled like the ticker is not the ticker (Agilent is A, ON Semiconductor is ON).
        assertEquals("A: A strong quarter for margins", PulseText.tickerLine("A", "A strong quarter for margins"))
        assertEquals("ON: On guidance, shares fell", PulseText.tickerLine("ON", "On guidance, shares fell"))
    }

    @Test
    fun `pipeline jargon about headlines reads as plain words`() {
        assertEquals(
            "No news headlines came in for this issue.",
            PulseText.clean("No bounded context headlines were available for this cycle."),
        )
    }

    @Test
    fun `margin changes read in points, as the report writes them`() {
        assertEquals("+1.0 points", com.thesis.mobile.ui.format.Fmt.marginPoints(1.04))
        assertEquals("\u22120.3 points", com.thesis.mobile.ui.format.Fmt.marginPoints(-0.3))
        assertEquals("0.0 points", com.thesis.mobile.ui.format.Fmt.marginPoints(0.01))
    }

    @Test
    fun `a Pulse line that already names its ticker is not prefixed twice`() {
        assertEquals("AAPL moved on.", PulseText.clean("AAPL: AAPL moved on."))
        assertEquals(
            "AAPL’s thesis went from up to date to needs another look.",
            PulseText.clean("AAPL: AAPL moved from current to triggered."),
        )
    }
}
