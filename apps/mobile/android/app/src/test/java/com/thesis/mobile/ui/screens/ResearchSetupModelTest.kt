package com.thesis.mobile.ui.screens

import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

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
        assertEquals("the newest report's year", ResearchSetupCopy.deepDive("2025"), options[1].note)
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

    @Test
    fun aDeepDiveBringsItsCompanyToCompaniesOnceUnlessThePersonRemovedIt() {
        assertEquals("newest first, each once", listOf("NVDA", "AAPL"), deepDivesToFollow(history, emptyList(), emptyList()))
        assertEquals(listOf("AAPL"), deepDivesToFollow(history, listOf("nvda"), emptyList()))
        assertEquals("removed by the person", listOf("NVDA"), deepDivesToFollow(history, emptyList(), listOf("AAPL")))
        assertEquals(emptyList<String>(), deepDivesToFollow(history, listOf("NVDA"), listOf("AAPL")))
    }

    @Test
    fun aTickerWrittenAnotherWayIsTheSameCompany() {
        val brk = listOf(dive("b1", "BRK.B", "05"), dive("b2", "BRK-B", "04"))
        assertEquals(listOf("BRK.B"), deepDivesToFollow(brk, emptyList(), emptyList()))
        assertEquals(emptyList<String>(), deepDivesToFollow(brk, listOf("BRK-B"), emptyList()))
        assertEquals(emptyList<String>(), deepDivesToFollow(brk, emptyList(), listOf("BRK-B")))
        assertEquals("the one you have is opened, not got again", "b1", storedReportFor("brk-b", brk)?.reportId)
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
        assertEquals("the exact name", "KO", companyFor("coca-cola co", results, emptyList(), emptyMap())?.first)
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

    /** Search on the keyboard once took the first of the list: Grupo Televisa for "Visa". */
    @Test
    fun aNameThatFitsSeveralCompaniesPicksNone() {
        val visa = listOf(TickerSearchItem("TV", "Grupo Televisa, S.A.B.", "NYSE"), TickerSearchItem("V", "VISA INC.", "NYSE"))
        assertNull(companyFor("Visa", visa, emptyList(), emptyMap()))
        assertEquals("V", companyFor("visa inc.", visa, emptyList(), emptyMap())?.first)
        // Followed or not, one company is not preferred over the others.
        assertNull(companyFor("Visa", visa, listOf("TV"), mapOf("TV" to "Grupo Televisa, S.A.B.")))
        val alphabet = listOf(TickerSearchItem("GOOG", "Alphabet Inc.", "NASDAQ"), TickerSearchItem("GOOGL", "Alphabet Inc.", "NASDAQ"))
        assertNull("two shares with one name", companyFor("Alphabet Inc.", alphabet, emptyList(), emptyMap()))
    }
}
