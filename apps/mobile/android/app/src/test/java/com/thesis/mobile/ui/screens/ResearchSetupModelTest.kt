package com.thesis.mobile.ui.screens

import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

/** The page that picks companies: who is on the list, and what a tool opens with. */
class ResearchSetupModelTest {
    private fun dive(id: String, ticker: String, day: String) = ReportHistoryItem(id, "j-$id", TYPE_DEEP_DIVE, ticker, "2026-12-${day}T08:00:00Z")

    private val history = listOf(
        dive("r1", "AAPL", "01"),
        dive("r2", "nvda", "20"),
        dive("r3", "AAPL", "10"),
        ReportHistoryItem("p1", "j", "pulse", null, "2026-12-24T06:00:00Z"),
    )

    @Test
    fun deepDivesComeFirstThenFollowedNamesThenTheOnesTyped() {
        val options = companyOptions(
            history = history,
            watchlist = listOf("LLY", "AAPL"),
            added = listOf("KO", "LLY"),
            companyNames = mapOf("NVDA" to "NVIDIA Corp."),
            filingPeriods = mapOf("r3" to "FY2025"),
        )
        assertEquals(listOf("NVDA", "AAPL", "LLY", "KO"), options.map { it.ticker })
        assertEquals("NVIDIA Corp.", options.first().name)
        assertEquals("the newest report's year", ResearchSetupCopy.deepDive("FY2025"), options[1].note)
        assertEquals(listOf(ResearchSetupCopy.YOU_FOLLOW, ResearchSetupCopy.ADDED_BY_YOU), options.drop(2).map { it.note })
    }

    @Test
    fun compareOpensOnTheLastComparisonElseOnYourDeepDives() {
        val followed = listOf("LLY", "ORCL", "SPCX", "KO")
        assertEquals(listOf("NVDA", "AAPL", "LLY", "ORCL", "SPCX"), compareStart(ResearchSettings(), history, followed))
        val chosen = ResearchSettings(compareTickers = listOf("KO", "PEP"))
        assertEquals(listOf("KO", "PEP"), compareStart(chosen, history, followed))
        assertEquals("nothing to compare yet", listOf("LLY"), compareStart(ResearchSettings(), emptyList(), listOf("LLY")))
    }

    private fun ms(day: String) = Instant.parse("2026-12-${day}T12:00:00Z").toEpochMilli()

    @Test
    fun aRemovedCompanyLeavesResearch() {
        val gone = ResearchSettings().without("NVDA")
        assertEquals(listOf("r1", "r3", "p1"), recentHistory(history, gone, emptyList(), ::builtAt).map { it.reportId })
        assertEquals(listOf("AAPL"), deepDiveTickers(offeredHistory(history, gone, emptyList(), ::builtAt)))
        assertEquals("opened again, it is back", history, recentHistory(history, gone.with("NVDA"), emptyList(), ::builtAt))
        assertEquals("followed again on another phone", history, recentHistory(history, gone, listOf("nvda"), ::builtAt))

        val reading = LastViewedReport("r2", "NVDA", "DEEP_DIVE", null, ms("21"))
        assertNull(recentContinue(reading, gone, emptyList()))
        assertEquals(reading, recentContinue(reading, gone, listOf("NVDA")))
        assertEquals(reading, recentContinue(reading, gone.with("NVDA"), emptyList()))
    }

    @Test
    fun aTickerWrittenAnotherWayIsTheSameCompany() {
        val brk = listOf(dive("b1", "BRK.B", "05"))
        val gone = ResearchSettings().without("BRK-B")
        assertEquals(emptyList<ReportHistoryItem>(), recentHistory(brk, gone, emptyList(), ::builtAt))
        assertEquals(brk, offeredHistory(brk, gone, listOf("BRK-B"), ::builtAt))
        assertEquals("the one you have is opened, not got again", "b1", storedReportFor("brk-b", brk)?.reportId)
    }

    @Test
    fun clearingEmptiesTheRecentListAndKeepsTheCompaniesYouFollow() {
        val cleared = ResearchSettings(recentClearedAtMs = ms("22"))
        assertEquals("only what came after", listOf("p1"), recentHistory(history, cleared, listOf("AAPL"), ::builtAt).map { it.reportId })
        assertEquals("a followed company is still offered", listOf("AAPL"), deepDiveTickers(offeredHistory(history, cleared, listOf("AAPL"), ::builtAt)))
        assertEquals(emptyList<ReportHistoryItem>(), offeredHistory(history, cleared, emptyList(), ::builtAt))
        // Opened after it was cleared, a Deep Dive is recent again, whenever it was made; its company brings its others.
        val openedLater = { item: ReportHistoryItem -> if (item.reportId == "r1") Instant.ofEpochMilli(ms("23")) else builtAt(item) }
        assertEquals(listOf("r1", "p1"), recentHistory(history, cleared, emptyList(), openedLater).map { it.reportId })
        assertEquals(listOf("r1", "r3"), offeredHistory(history, cleared, emptyList(), openedLater).map { it.reportId })
        assertNull(recentContinue(LastViewedReport("r3", "AAPL", "DEEP_DIVE", null, ms("20")), cleared, emptyList()))
        assertEquals("nothing cleared yet", history, recentHistory(history, ResearchSettings(), emptyList()) { null })
    }

    @Test
    fun stressRunsOnEveryFollowedNameUntilThePersonPicks() {
        assertEquals(listOf("AAPL", "LLY"), stressCompanies(ResearchSettings(), listOf("aapl", "LLY", " ")))
        assertEquals(listOf("KO"), stressCompanies(ResearchSettings(stressTickers = listOf("KO")), listOf("AAPL")))
        // A run without a pick takes every followed name, so the page shows every one of them.
        assertEquals(30, stressCompanies(ResearchSettings(), (1..30).map { "T$it" }).size)
    }

    @Test
    fun onlyTheWholeFollowedListIsStoredAsEveryName() {
        val followed = (1..30).map { "T$it" }
        assertEquals(emptyList<String>(), stressPick(followed.reversed(), followed))
        assertEquals(followed.take(20), stressPick(followed.take(20), followed))
        assertEquals(followed + "KO", stressPick(followed + "KO", followed))
    }

    @Test
    fun theFieldFindsACompanyByTickerOrName() {
        val results = listOf(TickerSearchItem("KO", "Coca-Cola Co", "NYSE"), TickerSearchItem("COKE", "Coca-Cola Consolidated", "NASDAQ"))
        assertEquals("KO" to "Coca-Cola Co", companyFor("ko", results, emptyList(), emptyMap()))
        assertEquals("KO", companyFor("coca", results, emptyList(), emptyMap())?.first)
        assertEquals("LLY" to "Eli Lilly", companyFor("LLY", emptyList(), listOf("LLY"), mapOf("LLY" to "Eli Lilly")))
        assertNull(companyFor("ZZZZ", results, emptyList(), emptyMap()))
        assertNull(companyFor("  ", results, emptyList(), emptyMap()))
    }

    @Test
    fun theLimitIsOneNumberAndOneSentence() {
        assertEquals("Pick 2 to 5 companies", ResearchSetupCopy.PICK_LIMIT)
        assertEquals(ResearchSetupCopy.PICK_LIMIT, NamesCopy.COMPARE_PICK)
        assertEquals("the table holds what a person may pick", CompareTableModel.MAX_COLUMNS, ResearchSettings.COMPARE_MAX)
        assertEquals(COMPARE_MAX, ResearchSettings.COMPARE_MAX)
    }
}
