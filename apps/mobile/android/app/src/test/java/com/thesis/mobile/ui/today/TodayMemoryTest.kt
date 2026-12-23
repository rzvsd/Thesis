package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayQuarterView
import com.thesis.mobile.model.TodaySalesView
import com.thesis.mobile.model.TodayView
import java.time.Instant
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the phone remembers: visits, the sales you have seen, and your guesses. */
class TodayMemoryTest {

    private val today = LocalDate.of(2027, 1, 28)
    private val now = Instant.parse("2027-01-28T08:00:00Z")
    private val sep = LocalDate.of(2026, 9, 30)
    private val dec = LocalDate.of(2026, 12, 31)

    private fun company(ticker: String, end: LocalDate? = sep, filed: LocalDate? = end?.plusDays(28), news: List<TodayNewsView> = emptyList(), pending: Boolean = false) =
        TodayCompanyView(
            ticker, ticker, pending = pending, news = news,
            sales = end?.let { TodaySalesView("USD", TodayQuarterView(it.minusDays(91), it, 1e9, null, null, null, null, filed), null, false, emptyList()) },
        )

    private fun news(at: String) = TodayNewsView(isResults = false, did = "published news", at = Instant.parse(at))
    private fun view(vararg companies: TodayCompanyView) = TodayView(now, null, null, companies.toList(), emptyList())
    private fun guess(ticker: String, end: LocalDate, more: Boolean = true, baseline: Double = 19.0) = TodayGuess(ticker, end, more, baseline)

    // ---- Visits

    @Test
    fun onTheFirstVisitNothingIsNew() {
        val first = TodayMemory().visit(TodayMemory(), null, now)
        assertNull(first.lookedAt)
        val c = company("MSFT", dec, news = listOf(news("2027-01-28T07:00:00Z")))
        assertFalse(first.isUnseen(c, c.news.single()))
        assertFalse(first.salesAreNew(c))
        assertFalse(first.follow(view(c)).salesAreNew(c))
    }

    @Test
    fun aShortBreakIsTheSameVisitAndALongOneIsNot() {
        val left = now.minusSeconds(8 * 3600)
        val during = TodayMemory(lookedAt = left)
        val saved = during.left(view(), now)
        assertEquals(now, saved.lookedAt)
        assertEquals(left, during.visit(saved, now, now.plusSeconds(29 * 60)).lookedAt)
        assertEquals(now, during.visit(saved, now, now.plusSeconds(30 * 60)).lookedAt)
        // A clock set back by a day does not hold a visit open.
        assertEquals(now, during.visit(saved, now, now.minusSeconds(24 * 3600)).lookedAt)
    }

    @Test
    fun aVisitWithoutAPageLeavesTheMemoryAsItWas() {
        val memory = TodayMemory(lookedAt = now)
        assertSame(memory, memory.left(null, now.plusSeconds(60)))
    }

    @Test
    fun newsIsNewUntilItWasOnThePage() {
        val old = news("2027-01-27T21:00:00Z")
        val memory = TodayMemory().left(view(company("NVDA", news = listOf(old))), now)
        // Reached the page after you left, though its time is before that.
        val late = news("2027-01-28T07:59:00Z")
        val c = company("NVDA", news = listOf(late, old))
        assertTrue(memory.isUnseen(c, late))
        assertFalse(memory.isUnseen(c, old))
    }

    @Test
    fun aCompanyAddedSinceBringsOldNewsThatIsNotNew() {
        val memory = TodayMemory().left(view(company("NVDA"), company("SAP", pending = true)), now)
        val old = news("2027-01-24T08:00:00Z")
        listOf("AAPL", "SAP").forEach { assertFalse(it, memory.isUnseen(company(it, news = listOf(old)), old)) }
        val fresh = news("2027-01-28T09:00:00Z")
        assertTrue(memory.isUnseen(company("AAPL", news = listOf(fresh)), fresh))
        // The SEC was down on the day it was added: nothing was read, so nothing was seen.
        val down = TodayMemory().left(view(TodayCompanyView("KO", "KO", stale = true)), now)
        assertFalse(down.isUnseen(company("KO", news = listOf(old)), old))
    }

    // ---- Sales

    @Test
    fun aNewQuarterArrivesOnceAndKeepsItsDay() {
        val memory = TodayMemory().follow(view(company("MSFT", sep)))
        val out = company("MSFT", dec, filed = today.minusDays(1))
        assertFalse(memory.salesAreNew(company("MSFT", sep)))
        assertTrue(memory.salesAreNew(out))
        assertEquals(today, memory.salesSince(out, today))
        val seen = memory.salesSeen("MSFT", dec, today)
        assertFalse(seen.salesAreNew(out))
        assertEquals(today, seen.salesSince(out, today.plusDays(3)))
        assertSame(seen, seen.salesSeen("MSFT", dec, today.plusDays(1)))
        assertSame(seen, seen.salesSeen("MSFT", sep, today.plusDays(1)))
    }

    @Test
    fun aCorrectedLastDayIsNotANewQuarter() {
        val memory = TodayMemory().follow(view(company("AAPL", LocalDate.of(2026, 9, 26))))
        assertFalse(memory.salesAreNew(company("AAPL", LocalDate.of(2026, 9, 30))))
    }

    @Test
    fun aCompanyYouHaveJustAddedStartsWithWhatItHas() {
        val memory = TodayMemory().follow(view(company("MSFT", sep)))
        val added = company("NVDA", dec, filed = today.minusDays(1))
        assertFalse(memory.salesAreNew(added))
        val followed = memory.follow(view(company("MSFT", sep), added))
        assertFalse(followed.salesAreNew(added))
        assertEquals(today.minusDays(1), followed.salesSince(added, today))
        // Without sales yet it starts when they come.
        assertNull(memory.follow(view(company("SAP", null))).seenSales["SAP"])
    }

    @Test
    fun afterALongAbsenceOldSalesAreNoEvent() {
        val memory = TodayMemory().follow(view(company("MSFT", sep)))
        val back = LocalDate.of(2027, 4, 20)
        val old = company("MSFT", dec, filed = LocalDate.of(2027, 1, 27))
        assertEquals(LocalDate.of(2027, 1, 27), memory.salesSince(old, back))
        // Unless you want to know how your guess turned out.
        assertEquals(back, memory.with(guess("MSFT", dec)).salesSince(old, back))
        // Three weeks away is not long: the sales are still new to you.
        assertEquals(LocalDate.of(2027, 2, 20), memory.salesSince(old, LocalDate.of(2027, 2, 20)))
        // An unknown day is taken as new.
        assertEquals(back, memory.salesSince(company("MSFT", dec, filed = null), back))
    }

    @Test
    fun aCompanyNoLongerFollowedIsForgotten() {
        val memory = TodayMemory().follow(view(company("MSFT"), company("NVDA"))).with(guess("NVDA", dec)).with(guess("MSFT", dec))
        val next = memory.follow(view(company("MSFT")))
        assertEquals(setOf("MSFT"), next.seenSales.keys)
        assertEquals(listOf("MSFT"), next.guesses.map { it.ticker })
        // The server answers for thirty companies at most: one that is missing then can still be followed.
        val full = memory.follow(view(*Array(30) { company("C$it") }))
        assertEquals(setOf("MSFT", "NVDA"), full.guesses.map { it.ticker }.toSet())
        assertTrue("NVDA" in full.seenSales)
    }

    // ---- Guesses

    @Test
    fun aGuessIsFoundWhenTheQuarterEndsAWeekOff() {
        val memory = TodayMemory().with(guess("NVDA", LocalDate.of(2027, 1, 24)))
        assertEquals(true, memory.guess("NVDA", LocalDate.of(2027, 1, 31))?.more)
        assertNull(memory.guess("NVDA", LocalDate.of(2026, 10, 25)))
        assertNull(memory.guess("NVDA", LocalDate.of(2027, 4, 25)))
    }

    @Test
    fun aChangedGuessReplacesTheOldOneAndLeavesTheOthers() {
        val memory = TodayMemory().with(guess("MSFT", sep)).with(guess("AAPL", dec)).with(guess("MSFT", dec)).with(guess("MSFT", dec.minusDays(5), more = false))
        assertEquals(3, memory.guesses.size)
        assertEquals(false, memory.guess("MSFT", dec)?.more)
        assertEquals(true, memory.guess("MSFT", sep)?.more)
        assertEquals(true, memory.guess("AAPL", dec)?.more)
    }

    @Test
    fun aGuessIsSettledFromOnePointOn() {
        fun settle(more: Boolean, baseline: Double, growth: Double?) = TodayGuesses.settle(guess("X", dec, more, baseline), growth)
        assertEquals(GuessResult.Right, settle(true, 18.8, 21.0))
        assertEquals(GuessResult.Wrong, settle(false, 18.8, 21.0))
        assertEquals(GuessResult.Right, settle(false, 3.0, -2.0))
        assertEquals(GuessResult.Wrong, settle(true, -3.0, -4.0))
        assertEquals(GuessResult.Same, settle(true, 18.8, 19.7))
        assertEquals(GuessResult.Same, settle(false, 18.8, 18.8))
        assertEquals(GuessResult.NotComparable, settle(true, 18.8, null))
        // Exactly one point, though 8.2 - 7.2 is 0.9999999999999991 for a computer.
        assertEquals(GuessResult.Right, settle(true, 7.2, 8.2))
        assertEquals(GuessResult.Right, settle(false, 8.2, 7.2))
    }
}
