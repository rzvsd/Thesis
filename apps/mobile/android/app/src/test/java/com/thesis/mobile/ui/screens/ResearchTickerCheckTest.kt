package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.TickerSearchItem
import org.junit.Assert.assertEquals
import org.junit.Test

/** Phone test T-06: Research never offers to build a ticker no listed company has. */
class ResearchTickerCheckTest {
    private val msft = TickerSearchItem("MSFT", "Microsoft Corp", "NASDAQ")

    private fun check(
        symbol: String,
        server: List<TickerSearchItem> = emptyList(),
        serverQuery: String? = null,
        stored: Boolean = false,
        watchlist: List<String> = emptyList(),
        companyNames: Map<String, String> = emptyMap(),
    ) = tickerCheck(symbol, stored, watchlist, companyNames, server, serverQuery)

    @Test
    fun `a ticker the server answered with no company is missing`() {
        assertEquals(TickerCheck.Missing, check("ZZZZZ", emptyList(), "ZZZZZ"))
    }

    @Test
    fun `a company name query that found other tickers is missing as a ticker`() {
        assertEquals(TickerCheck.Missing, check("MICROSOFT", listOf(msft), "MICROSOFT"))
    }

    @Test
    fun `the server's exact match exists`() {
        assertEquals(TickerCheck.Exists, check("MSFT", listOf(msft), "MSFT"))
    }

    @Test
    fun `an answer for an earlier query proves nothing`() {
        assertEquals(TickerCheck.Unchecked, check("ZZZZZ", listOf(msft), "MS"))
        assertEquals(TickerCheck.Unchecked, check("ZZZZZ", emptyList(), null))
    }

    @Test
    fun `your names and stored reports exist without asking the server`() {
        assertEquals(TickerCheck.Exists, check("AAPL", emptyList(), "AAPL", watchlist = listOf("aapl")))
        assertEquals(TickerCheck.Exists, check("NVDA", emptyList(), "NVDA", stored = true))
        assertEquals(TickerCheck.Exists, check("TSLA", companyNames = mapOf("TSLA" to "Tesla")))
    }

    @Test
    fun `dash and dot forms are one ticker`() {
        val brk = TickerSearchItem("BRK.B", "Berkshire Hathaway", "NYSE")
        assertEquals(TickerCheck.Exists, check("BRK-B", listOf(brk), "BRK-B"))
    }

    @Test
    fun `an empty field is unchecked`() {
        assertEquals(TickerCheck.Unchecked, check("  "))
    }
}
