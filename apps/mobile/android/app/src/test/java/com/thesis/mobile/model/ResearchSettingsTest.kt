package com.thesis.mobile.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ResearchSettingsTest {

    @Test
    fun `comes back as it was stored`() {
        val settings = ResearchSettings(
            compareTickers = listOf("AAPL", "ORCL"),
            compareRows = listOf("Revenue", "Eps"),
            macroWeights = mapOf("EIA_WTI_SPOT" to 0.0, "BEA_REAL_GDP" to 2.0),
            shocks = mapOf("usd_up" to 15.0),
            stressTickers = listOf("LLY"),
            dcfTicker = "AAPL",
            dcf = mapOf("AAPL" to DcfChoice(growth = 8.0, shareChange = -5.0, marketCap = 3e12), "ORCL" to DcfChoice(startCash = 1e10)),
            compareChart = "Operating",
            removed = listOf("NVDA", "BRK-B"),
            recentClearedAtMs = 1_798_000_000_000L,
        )
        assertEquals(settings, ResearchSettings.decode(ResearchSettings.encode(settings)))
        assertEquals(ResearchSettings(), ResearchSettings.decode(ResearchSettings.encode(ResearchSettings())))
    }

    @Test
    fun `reads as shipped when nothing usable is stored`() {
        listOf(null, "", "not json", "[1,2]", """{"compare_tickers":"AAPL","dcf":7}""").forEach { raw ->
            assertEquals(ResearchSettings(), ResearchSettings.decode(raw))
        }
        assertNull(ResearchSettings.decode("""{"dcf_ticker":" "}""").dcfTicker)
        assertEquals(
            listOf("A", "B", "C", "D", "E"),
            ResearchSettings.decode("""{"compare_tickers":["a","b","a","c","d","e","f"]}""").compareTickers,
        )
    }

    @Test
    fun `a normal weight and an untouched company are not stored`() {
        val s = ResearchSettings().withMacroWeight("X", 2.0)
        assertEquals(mapOf("X" to 2.0), s.macroWeights)
        assertEquals(ResearchSettings(), s.withMacroWeight("X", 1.0))
        val d = ResearchSettings().withDcf("AAPL", DcfChoice(growth = 5.0))
        assertEquals(ResearchSettings(), d.withDcf("AAPL", DcfChoice()))
    }

    @Test
    fun `a removed company leaves every tool and comes back when it is used again`() {
        val s = ResearchSettings(
            compareTickers = listOf("AAPL", "KO"),
            stressTickers = listOf("KO", "AAPL"),
            dcfTicker = "AAPL",
            dcf = mapOf("AAPL" to DcfChoice(growth = 8.0)),
        )
        val gone = s.without(" aapl ")
        assertEquals(listOf("AAPL"), gone.removed)
        assertEquals(listOf("KO"), gone.compareTickers)
        assertEquals(listOf("KO"), gone.stressTickers)
        assertNull(gone.dcfTicker)
        assertEquals("what the person typed in the calculator is kept", s.dcf, gone.dcf)
        assertEquals("removed twice is removed once", listOf("KO", "AAPL"), gone.without("KO").without("AAPL").removed)
        assertEquals(emptyList<String>(), gone.with("aapl").removed)
        assertEquals("another company changes nothing", gone, gone.with("KO"))
        assertEquals(gone, gone.with(null))
        assertEquals(s, s.without(" "))
        var many = ResearchSettings()
        repeat(ResearchSettings.REMOVED_MAX + 3) { many = many.without("T$it") }
        assertEquals(ResearchSettings.REMOVED_MAX, many.removed.size)
        assertEquals("T3", many.removed.first())
    }

    @Test
    fun `clearing keeps only followed companies in the tools`() {
        val s = ResearchSettings(
            compareTickers = listOf("AAPL", "BRK-B"),
            compareRows = listOf("Eps"),
            stressTickers = listOf("KO"),
            dcfTicker = "AAPL",
            dcf = mapOf("AAPL" to DcfChoice(growth = 8.0)),
            compareChart = "Debt",
        )
        val none = s.cleared(5L, emptyList())
        assertEquals(ResearchSettings(compareRows = s.compareRows, dcf = s.dcf, compareChart = "Debt", recentClearedAtMs = 5L), none)
        assertEquals(listOf("BRK-B"), s.cleared(5L, listOf("brk.b")).compareTickers)
    }

    @Test
    fun `two spellings of one ticker are one company`() {
        val gone = ResearchSettings(dcfTicker = "BRK.B").without("BRK-B")
        assertNull(gone.dcfTicker)
        assertEquals(listOf("BRK.B"), gone.without("BRK.B").removed)
        assertEquals(emptyList<String>(), gone.with("brk.b").removed)
    }

    @Test
    fun `settings stored before these choices existed read as shipped`() {
        val old = ResearchSettings.decode("""{"compare_tickers":["AAPL"],"dcf":[]}""")
        assertNull(old.compareChart)
        assertEquals(emptyList<String>(), old.removed)
        assertEquals(0L, old.recentClearedAtMs)
    }

    @Test
    fun `keeps the companies changed last`() {
        var s = ResearchSettings()
        repeat(ResearchSettings.DCF_MAX + 5) { i -> s = s.withDcf("T$i", DcfChoice(growth = 1.0)) }
        s = s.withDcf("T10", DcfChoice(growth = 2.0))
        assertEquals(ResearchSettings.DCF_MAX, s.dcf.size)
        assertEquals("T10", s.dcf.keys.last())
        assertEquals("T5", s.dcf.keys.first())
    }
}
