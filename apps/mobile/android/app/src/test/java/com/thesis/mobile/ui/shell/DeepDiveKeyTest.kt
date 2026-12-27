package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.PeriodChoice
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.network.ProductApiException
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeepDiveKeyTest {
    private val year = DeepDiveKey("AAPL", "2025-FY")
    private val loading = PeriodsState("AAPL")
    private val choices = PeriodChoices("AAPL", "Apple Inc.", "2025-FY", listOf(PeriodChoice("2025-FY")), emptyList())
    private val nothing = choices.copy(newest = null, years = emptyList())

    @Test
    fun aPurchaseCarriesItsPeriodAndAnOlderOneHasNone() {
        assertEquals("AAPL|2025-FY", year.profileId)
        assertEquals(year, DeepDiveKey.ofProfileId(year.profileId))
        assertEquals("AAPL", DeepDiveKey("AAPL").profileId)
        assertEquals(DeepDiveKey("AAPL"), DeepDiveKey.ofProfileId("AAPL"))
        // Google takes at most 64 characters.
        assertTrue(DeepDiveKey("ABCDEFGHIJ.PRK", "2025-FY").profileId.length <= 64)
        for (bad in listOf(null, "", " ", "|2025-FY", "AAPL|", "AAPL|2025", "AAPL|2025-FY|x")) {
            assertNull(bad, DeepDiveKey.ofProfileId(bad))
        }
    }

    @Test
    fun theNameSaysThePeriod() {
        assertEquals("AAPL 2025", year.name)
        assertEquals("AAPL Q2 2026", DeepDiveKey.of(" aapl", "2026-q2").name)
        assertEquals("AAPL", DeepDiveKey.of("AAPL", "soon").name)
    }

    @Test
    fun everyWayTheListFailsIsKnown() {
        fun problem(error: Throwable) = loading.after(null, error).problem
        assertEquals(PeriodsProblem.Offline, problem(IOException("offline")))
        assertEquals(PeriodsProblem.SecUnavailable, problem(ProductApiException(503, "no", "sec_unavailable")))
        assertEquals(PeriodsProblem.UnknownCompany, problem(ProductApiException(404, "no", "ticker_not_found")))
        assertEquals("a server without the route", PeriodsProblem.Failed, problem(ProductApiException(404, "no", "not_found")))
        assertEquals(PeriodsProblem.SecUnavailable, loading.after(nothing.copy(secUnavailable = true), null).problem)
    }

    @Test
    fun yearsWithoutQuartersFromASecThatDidNotAnswerAreNotTheWholeList() {
        assertTrue(choices.copy(secUnavailable = true).quartersUnread)
        assertFalse("a company from outside the US", choices.quartersUnread)
        assertFalse("an older list", choices.copy(quarters = listOf(PeriodChoice("2026-Q1")), secUnavailable = true).quartersUnread)
    }

    @Test
    fun anEmptyListIsAnAnswerAndAShownListStaysWhenANewerOneFails() {
        assertEquals(PeriodsState("AAPL", nothing), loading.after(nothing, null))
        val shown = PeriodsState("AAPL", choices)
        assertEquals(shown, shown.after(null, IOException("offline")))
        assertEquals(shown, shown.after(nothing.copy(secUnavailable = true), null))
    }
}
