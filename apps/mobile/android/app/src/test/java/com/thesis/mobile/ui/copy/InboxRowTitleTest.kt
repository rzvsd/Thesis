package com.thesis.mobile.ui.copy

import org.junit.Assert.assertEquals
import org.junit.Test

/** `InboxCopy.rowTitle`: an Inbox row whose line 1 shows the ticker does not repeat it in its title (rubric V3). */
class InboxRowTitleTest {

    @Test
    fun `a leading ticker goes and the title starts with a capital`() {
        assertEquals("Thesis drifted on data center margin", InboxCopy.rowTitle("NVDA thesis drifted on data center margin", "NVDA"))
        assertEquals("Reports Thursday after the close", InboxCopy.rowTitle("AAPL reports Thursday after the close", "aapl"))
        // Titles made by notificationTitle(type, ticker) end in ": TICKER".
        assertEquals("Contrarian signal", InboxCopy.rowTitle("Contrarian signal: AAPL", "AAPL"))
        assertEquals("Earnings preview", InboxCopy.rowTitle("MSFT: earnings preview", "MSFT"))
    }

    @Test
    fun `a trailing for or on the ticker goes`() {
        assertEquals("Report refresh paused", InboxCopy.rowTitle("Report refresh paused for TSLA", "TSLA"))
        assertEquals("New 10-Q filed", InboxCopy.rowTitle("New 10-Q filed on AMZN.", "AMZN"))
    }

    @Test
    fun `a title that names the ticker in passing, or only the ticker, is kept`() {
        assertEquals("NVDA’s margin narrowed", InboxCopy.rowTitle("NVDA’s margin narrowed", "NVDA"))
        assertEquals("Margin narrowed at NVDAX peers", InboxCopy.rowTitle("Margin narrowed at NVDAX peers", "NVDA"))
        assertEquals("NVDA", InboxCopy.rowTitle("NVDA", "NVDA"))
        assertEquals("Today’s Pulse is ready", InboxCopy.rowTitle("Today’s Pulse is ready", null))
    }

    @Test
    fun `the server's fixed titles read in the app's words, every other title as it comes`() {
        assertEquals("Price against the story: AAPL", InboxCopy.title("Contrarian alert: AAPL"))
        assertEquals("Price against the story", InboxCopy.rowTitle("Contrarian alert: AAPL", "AAPL"))
        assertEquals("Results day: BRK.B", InboxCopy.title("Earnings War Room: BRK.B"))
        assertEquals("Results coming up", InboxCopy.rowTitle("Earnings preview: MSFT", "MSFT"))
        assertEquals("NVDA: warning line crossed", InboxCopy.title("NVDA kill switch fired"))
        assertEquals("Warning line crossed", InboxCopy.rowTitle("NVDA kill switch fired", "NVDA"))
        assertEquals("Your week is ready", InboxCopy.rowTitle("Weekly digest", null))
        assertEquals("Morning markets is ready", InboxCopy.title("Your Pulse is ready"))
        listOf("Weekly digest of the war", "Earnings preview: margins fell", "Your AAPL Deep Dive is 50 days old").forEach {
            assertEquals(it, InboxCopy.title(it))
        }
    }

    @Test
    fun `the titles the server writes now are shown as they come, without the ticker in a row`() {
        mapOf(
            "AAPL: warning line crossed" to "Warning line crossed",
            "Price against the story: AAPL" to "Price against the story",
            "Results coming up: AAPL" to "Results coming up",
            "Results day: AAPL" to "Results day",
            "AAPL published its quarterly report (10-Q)" to "Published its quarterly report (10-Q)",
            "AAPL needs a look" to "Needs a look",
            "Your week is ready" to "Your week is ready",
        ).forEach { (title, row) ->
            assertEquals(title, InboxCopy.title(title))
            assertEquals(row, InboxCopy.rowTitle(title, "AAPL"))
        }
    }
}
