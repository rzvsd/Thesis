package com.thesis.mobile.ui.today

import com.thesis.mobile.model.CompanyKeyNumbersView
import com.thesis.mobile.model.CompanyYearView
import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayNextQuarterView
import com.thesis.mobile.model.TodayNextResults
import com.thesis.mobile.model.TodayQuarterView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodaySalesView
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The company cards: what each says while it waits, when its results are out, and when its sales have arrived. */
class TodayCompaniesTest {

    private val zone = ZoneId.of("Europe/Bucharest")
    private val before = LocalDate.of(2026, 12, 23)
    private val after = LocalDate.of(2027, 1, 28)
    private fun day(raw: String): LocalDate = LocalDate.parse(raw)

    private val lastQuarter = TodayQuarterView(
        day("2026-07-01"), day("2026-09-30"), 92.3e9, 77.7e9, day("2025-07-01"), day("2025-09-30"), 18.8, day("2026-10-28"),
    )
    private val nextQuarter = TodayNextQuarterView(day("2026-10-01"), day("2026-12-31"), 81.3e9, day("2025-10-01"), day("2025-12-31"))
    private val outQuarter = TodayQuarterView(
        day("2026-10-01"), day("2026-12-31"), 98.4e9, 81.3e9, day("2025-10-01"), day("2025-12-31"), 21.0, day("2027-01-27"),
    )
    private val growth = listOf(12.0, 13.0, 18.0, 18.0, 17.0, 18.0, 18.0, 18.8)

    private fun sales(last: TodayQuarterView? = lastQuarter, next: TodayNextQuarterView? = nextQuarter, awaiting: Boolean = false, growth: List<Double?> = this.growth) =
        TodaySalesView("USD", last, next, awaiting, growth)

    private fun company(
        ticker: String = "MSFT", name: String = "Microsoft", sales: TodaySalesView? = sales(), due: String? = "2027-01-27", sure: Boolean = false,
        news: List<TodayNewsView> = emptyList(), pending: Boolean = false, stale: Boolean = false, out: String? = "2026-10-28T20:00:00Z",
    ) = TodayCompanyView(
        ticker, name, pending = pending, news = news, lastResults = out?.let(Instant::parse), stale = stale, sales = sales,
        nextResults = due?.let { TodayNextResults(day(it), sure) }, resultsUrl = "https://www.sec.gov/results",
    )

    /** The company with the sales that came out on 27 January. */
    private fun outCompany(ticker: String = "MSFT", name: String = "Microsoft", quarter: TodayQuarterView = outQuarter) =
        company(ticker, name, sales(quarter, null, growth = growth.drop(1) + quarter.growth), "2027-04-28", out = "2027-01-27T21:05:00Z")

    private fun news(at: String, isResults: Boolean = false, did: String = "told investors about a deal") =
        TodayNewsView(isResults, did, Instant.parse(at), "https://www.sec.gov/news")

    private fun seen(vararg tickers: String) = TodayMemory(seenSales = tickers.associateWith { SeenSales(day("2026-09-30"), day("2026-10-29")) })

    private fun cards(vararg companies: TodayCompanyView, today: LocalDate = before, memory: TodayMemory = TodayMemory()): List<CompanyCard> {
        val clock = Clock.fixed(today.atTime(9, 36).atZone(zone).toInstant(), zone)
        return TodayCompanies(companies.toList(), today, zone, Fmt(clock, zone, is24h = true), memory) { c ->
            c.nextResults?.let { TodayReminder("results:${c.ticker}", it.date, c.name, "") }
        }.cards()
    }

    private fun card(company: TodayCompanyView, today: LocalDate = before, memory: TodayMemory = TodayMemory()) = cards(company, today = today, memory = memory).single()

    // ---- States

    @Test
    fun aWaitingCardHasAnEmptyLineAndAGuess() {
        val card = card(company())
        assertEquals(CardState.Waiting, card.state)
        assertEquals(SalesLine("Sales, Oct to Dec", null), card.line)
        assertEquals("A year earlier $81.3B", card.under)
        assertEquals("35" to "days", card.count to card.countCaption)
        assertFalse(card.countIsWord)
        assertEquals("Its sales grew 19% in a year.", card.lead)
        assertEquals(listOf("Jul to Sep 2025" to "$77.7B", "Jul to Sep 2026" to "$92.3B"), card.bars.map { it.label to it.shown })
        assertEquals("Last time, sales were 19% higher than a year earlier. What do you expect next?", card.guess?.question)
        assertEquals(Triple("More than 19%", "Less than 19%", null), card.guess?.run { Triple(more, less, picked) })
        assertEquals("Results come around Wednesday 27 January. We check your guess for you.", card.guess?.how)
        assertNull(card.outcome)
        assertNull(card.engrave)
        assertNull(card.link)
        assertNotNull(card.reminder)
        assertEquals(
            "Microsoft. Results in about 35 days, around 27 January. Sales from October to December are still to come. A year earlier $81.3 billion.",
            card.spoken,
        )
    }

    @Test
    fun theCountIsDaysThenAMonthThenToday() {
        fun count(due: String?) = card(company(due = due)).run { Triple(count, countCaption, countIsWord) }
        assertEquals(Triple("1", "day", false), count("2026-12-24"))
        assertEquals(Triple("45", "days", false), count("2027-02-06"))
        assertEquals(Triple("Feb", "results", true), count("2027-02-07"))
        assertEquals(Triple("Today", "results", true), count("2026-12-23"))
        assertEquals(Triple("No", "date yet", true), count(null))
        assertEquals("a day that has passed is no date", Triple("No", "date yet", true), count("2026-12-22"))
    }

    @Test
    fun onTheDayOfResultsTheGuessIsClosedAndNoReminderIsOffered() {
        val card = card(company(due = "2026-12-23", sure = true))
        assertNull(card.guess)
        assertNull(card.reminder)
        assertEquals("Its results come today. The company has confirmed it.", card.next)
    }

    @Test
    fun onTheDayItselfTheSealSaysThatTheResultsAreOut() {
        val today = company("JPM", "JPMorgan", sales(awaiting = true), "2027-04-13", out = "2027-01-28T12:00:00Z")
        assertEquals("Out" to "today", card(today, after).run { count to countCaption })
    }

    @Test
    fun aBankWaitsForItsFullReport() {
        val bank = company("JPM", "JPMorgan", sales(awaiting = true), "2027-04-13", out = "2027-01-14T12:00:00Z")
        val card = card(bank, after)
        assertEquals(CardState.Awaiting, card.state)
        assertEquals(SalesLine("Sales, Oct to Dec", null), card.line)
        assertEquals("Results out on 14 January", card.under)
        assertEquals("Apr" to "next", card.count to card.countCaption)
        assertEquals("the growth is of the months before", "Before that, from Jul to Sep: its sales grew 19% in a year.", card.lead)
        assertEquals("Its results came out on 14 January.", card.outcome?.title)
        assertEquals(TodayCardCopy.WAITING_FOR_REPORT, card.outcome?.text)
        assertNull(card.guess)
        assertNull(card.engrave)
        assertEquals("https://www.sec.gov/results", card.link)
        assertTrue(card.linkFirst)
        assertEquals("JPMorgan. Results out on 14 January. The sales come with its full report. A year earlier $81.3 billion. Next results in April.", card.spoken)
        // A guess made before is not forgotten meanwhile.
        val guessed = card(bank, after, TodayMemory().with(TodayGuess("JPM", day("2026-12-31"), true, 8.2)))
        assertTrue(guessed.outcome!!.text, guessed.outcome!!.text.startsWith("You expected more than 8%. We check it when its full report arrives."))
    }

    @Test
    fun aCardWhoseSalesArrivedIsFilledInAndEngravedOnce() {
        val memory = seen("MSFT").with(TodayGuess("MSFT", day("2026-12-31"), true, 18.8))
        val card = card(outCompany(), after, memory)
        assertEquals(CardState.Arrived, card.state)
        assertEquals(SalesLine("Sales, Oct to Dec", "$98.4B"), card.line)
        assertEquals("A year earlier $81.3B", card.under)
        assertEquals("Its sales grew 21% in a year.", card.lead)
        assertEquals("Apr" to "next", card.count to card.countCaption)
        assertEquals(day("2026-12-31"), card.engrave)
        assertEquals("You expected more than 19%. It was 21%.", card.outcome?.title)
        assertEquals("You were right. Your guesses stay on this phone.", card.outcome?.text)
        assertEquals("Microsoft. Sales from October to December: $98.4 billion. A year earlier $81.3 billion. Next results in April.", card.spoken)
        // Seen: the same card, without the event, for a week.
        val seen = memory.salesSeen("MSFT", day("2026-12-31"), after)
        assertEquals(card.copy(engrave = null), card(outCompany(), after, seen))
        assertEquals(CardState.Arrived, card(outCompany(), after.plusDays(7), seen).state)
        assertEquals(CardState.Waiting, card(outCompany(), after.plusDays(8), seen).state)
    }

    @Test
    fun aNewlyAddedCompanyShowsFreshSalesWithoutTheEvent() {
        val memory = seen("AAPL").follow(TodayView(null, null, null, listOf(outCompany()), emptyList()))
        listOf(TodayMemory(), seen("AAPL"), memory).forEach {
            val card = card(outCompany(), after, it)
            assertEquals("$98.4B", card.line?.value)
            assertNull(card.engrave)
        }
        assertNull(card(outCompany(), after.plusDays(20), memory).engrave)
        assertEquals(CardState.Waiting, card(outCompany(), after.plusDays(20), memory).state)
    }

    @Test
    fun theSecsDayCanBeAheadOfTheReaders() {
        assertEquals(CardState.Arrived, card(outCompany(), day("2027-01-26")).state)
    }

    @Test
    fun afterALongAbsenceOnlyAGuessIsStillAnEvent() {
        val back = day("2027-04-20")
        assertEquals(CardState.Waiting, card(outCompany(), back, seen("MSFT")).state)
        val guessed = card(outCompany(), back, seen("MSFT").with(TodayGuess("MSFT", day("2026-12-31"), false, 18.8)))
        assertEquals(day("2026-12-31"), guessed.engrave)
        assertEquals("It went the other way. Your guesses stay on this phone.", guessed.outcome?.text)
    }

    @Test
    fun aCompanyThatIsBeingReadSaysOnlyThat() {
        val card = card(company(pending = true, sales = null, due = null, out = null))
        assertEquals(CardState.Reading, card.state)
        assertEquals(TodayPageCopy.CARD_READING, card.under)
        assertNull(card.line)
        assertTrue(card.bars.isEmpty() && card.seal.growth.isEmpty())
        assertEquals("Microsoft. Reading its reports.", card.spoken)
    }

    @Test
    fun aCompanyWithoutQuartersHasNoLineAndNoGuess() {
        val years = CompanyKeyNumbersView("EUR", listOf(34.2, 36.8, 38.0).mapIndexed { i, v -> CompanyYearView(2024 + i, null, v * 1e9) }, null)
        val sap = company("SAP", "SAP", null, due = "2027-01-21", out = null).copy(keyNumbers = years)
        val card = card(sap)
        assertEquals(CardState.NoSales, card.state)
        assertNull(card.line)
        assertNull(card.guess)
        assertNull(card.outcome)
        assertTrue(card.seal.growth.isEmpty())
        assertEquals("29" to TodayPageCopy.NOTHING_NEW, card.count to card.under)
        assertEquals(listOf("2025" to "€36.8B", "2026" to "€38.0B"), card.bars.map { it.label to it.shown })
        assertEquals(TodayPageCopy.NOTHING_THIS_WEEK, card.lead)
        assertEquals("SAP. Results in about 29 days, around 21 January. Nothing new.", card.spoken)
    }

    @Test
    fun aCompanyThatCouldNotBeReadDoesNotSayNothingNew() {
        val card = card(company("SAP", "SAP", null, null, out = null, stale = true))
        assertEquals(TodayCardCopy.NOT_CHECKED, card.under)
        assertEquals(TodayCardCopy.COULD_NOT_READ, card.lead)
        // An older copy is still true: its sales a year earlier do not change.
        assertEquals("A year earlier $81.3B", card(company(stale = true)).under)
    }

    // ---- News

    @Test
    fun freshNewsIsOnTheCardAndCanBeRead() {
        val card = card(company(news = listOf(news("2026-12-22T21:20:00Z"))))
        assertEquals(TodayPageCopy.NEWS_YESTERDAY, card.under)
        assertEquals("Yesterday at 23:20 it told investors about a deal.", card.lead)
        assertTrue(card.linkFirst)
        assertEquals("https://www.sec.gov/news", card.link)
        assertTrue(card.spoken, card.spoken.contains(". News yesterday. A year earlier"))
    }

    @Test
    fun olderNewsLeavesTheLineAlone() {
        val card = card(company(news = listOf(news("2026-12-18T10:00:00Z"))))
        assertEquals("A year earlier $81.3B", card.under)
        assertEquals("Its sales grew 19% in a year.", card.lead)
        assertFalse(card.linkFirst)
        // With no sales to tell, it is all there is: the card must not say that nothing happened.
        val sap = card(company("SAP", "SAP", null, news = listOf(news("2026-12-18T10:00:00Z"))))
        assertEquals("News on 18 Dec", sap.under)
        assertEquals("On Friday 18 December it told investors about a deal.", sap.lead)
    }

    @Test
    fun otherNewsOfTheSameDayDoesNotHideTheSales() {
        val card = card(outCompany().copy(news = listOf(news("2027-01-27T22:00:00Z"), news("2027-01-27T21:05:00Z", isResults = true))), after, seen("MSFT"))
        assertEquals("Its sales grew 21% in a year.", card.lead)
        assertEquals("https://www.sec.gov/results", card.link)
    }

    // ---- Growth in words

    @Test
    fun growthReadsWellAboveBelowAndAtZero() {
        fun last(growth: Double?) = card(company(sales = sales(lastQuarter.copy(growth = growth))))
        assertEquals("Its sales grew 412% in a year.", last(412.4).lead)
        assertEquals("Its sales fell 3% in a year.", last(-3.2).lead)
        assertEquals("Its sales stayed about the same.", last(0.4).lead)
        assertEquals("Its sales stayed about the same.", last(-0.4).lead)
        assertEquals("It sold $92.3B from Jul to Sep.", last(null).lead)
        assertNull("nothing to compare a guess with", last(null).guess)
        fun options(growth: Double) = last(growth).guess!!.run { listOf(question.substringBefore(". "), more, less) }
        assertEquals(listOf("Last time, sales were 3% lower than a year earlier", "A smaller drop, or growth", "A bigger drop"), options(-3.2))
        assertEquals(listOf("Last time, sales were about the same as a year earlier", "Higher sales", "Lower sales"), options(0.0))
    }

    @Test
    fun theOutcomeReadsWellAboveBelowAndAtZero() {
        fun title(more: Boolean, baseline: Double, growth: Double?) = TodayCardCopy.expected(more, baseline, growth)
        assertEquals("You expected a smaller drop, or growth. It was 2%.", title(true, -3.2, 2.0))
        assertEquals("You expected higher sales. They were 4% lower than a year earlier.", title(true, 0.0, -4.0))
        assertEquals("You expected lower sales. They were about the same as a year earlier.", title(false, 0.2, 0.1))
        assertEquals("You expected less than 19%.", title(false, 18.8, null))
    }

    @Test
    fun withoutAGuessTheCardComparesWithTheTimeBefore() {
        val card = card(outCompany(), after, seen("MSFT"))
        assertEquals("You made no guess this time.", card.outcome?.title)
        assertEquals("The time before, it was 19%. It is 21% now. You can make one for its next results.", card.outcome?.text)
        val alone = card(outCompany().let { it.copy(sales = it.sales!!.copy(growth = listOf(null, 21.0))) }, after, seen("MSFT"))
        assertEquals("Sales were 21% higher than a year earlier. You can make one for its next results.", alone.outcome?.text)
    }

    // ---- Guesses

    @Test
    fun aSavedGuessIsPickedAndKeepsWhatItWasComparedWith() {
        val memory = TodayMemory().with(TodayGuess("MSFT", day("2026-12-27"), true, 17.0))
        val guess = card(company(), memory = memory).guess!!
        assertEquals(true, guess.picked)
        assertEquals("More than 17%", guess.more)
        assertEquals("Saved. We check it when its report arrives, around 27 January or later. You can change it until then.", guess.how)
        val changed = memory.with(TodayGuess("MSFT", guess.quarterEnd, false, guess.baseline))
        assertEquals(1, changed.guesses.size)
        assertEquals(false, card(company(due = null), memory = changed).guess?.picked)
        assertEquals("Saved. We check it when its report arrives. You can change it until then.", card(company(due = null), memory = changed).guess?.how)
    }

    @Test
    fun twoCompaniesKeepTheirOwnGuesses() {
        val memory = seen("MSFT", "AAPL").with(TodayGuess("MSFT", day("2026-12-31"), true, 18.8)).with(TodayGuess("AAPL", day("2026-12-31"), false, 18.8))
        val cards = cards(outCompany(), outCompany("AAPL", "Apple"), today = after, memory = memory).associateBy { it.ticker }
        assertTrue(cards.getValue("MSFT").outcome!!.text.startsWith("You were right."))
        assertTrue(cards.getValue("AAPL").outcome!!.text.startsWith("It went the other way."))
    }

    @Test
    fun quartersOfDifferentLengthAreNotCompared() {
        val long = nextQuarter.copy(start = day("2026-10-26"), end = day("2027-01-31"), yearAgoStart = day("2025-10-27"), yearAgoEnd = day("2026-01-25"))
        val card = card(company(sales = sales(next = long)))
        assertNull("nobody could check it", card.guess)
        assertEquals(TodayCardCopy.NO_GUESS_POSSIBLE, card.outcome?.title)
        // Made before the dates were known: it stays, and is not judged in the end.
        val memory = seen("MSFT").with(TodayGuess("MSFT", day("2027-01-24"), true, 18.8))
        assertEquals(true, card(company(sales = sales(next = long)), memory = memory).guess?.picked)
        val out = card(outCompany(quarter = outQuarter.copy(end = day("2027-01-31"), growth = null)), after, memory)
        assertEquals("You expected more than 19%.", out.outcome?.title)
        assertEquals(TodayCardCopy.verdict(GuessResult.NotComparable), out.outcome?.text)
        assertNull("no guess and no growth: nothing to say", card(outCompany(quarter = outQuarter.copy(growth = null)), after).outcome)
    }

    @Test
    fun aMissingYearBeforeLeavesOneBarAndNoGuess() {
        val card = card(company(sales = sales(lastQuarter.copy(yearAgo = null, growth = null), nextQuarter.copy(yearAgo = null), growth = listOf(null, null))))
        assertEquals(listOf("Jul to Sep 2026"), card.bars.map { it.label })
        assertEquals(TodayPageCopy.NOTHING_NEW, card.under)
        assertNull(card.guess)
        assertTrue("no growth, no seal", card.seal.growth.isEmpty())
    }

    // ---- Order, colours, notes

    @Test
    fun whatJustHappenedComesFirstAndColoursStay() {
        val apple = company("AAPL", "Apple", due = "2027-02-10")
        val nvidia = company("NVDA", "NVIDIA", due = "2027-02-24", news = listOf(news("2027-01-28T06:00:00Z")))
        val late = company("PM", "Philip Morris International", due = null)
        val cards = cards(late, apple, nvidia, outCompany(), today = after, memory = seen("AAPL", "NVDA", "MSFT", "PM"))
        assertEquals(listOf("MSFT", "NVDA", "AAPL", "PM"), cards.map { it.ticker })
        assertEquals(listOf(3, 2, 1, 0), cards.map { it.hue })
        assertTrue(cards.all { it.seal.petals in 7..16 })
    }

    @Test
    fun yourNoteIsOnTheCard() {
        fun note(text: String, on: LocalDate?) = card(company(), memory = TodayMemory(notes = mapOf("MSFT" to TodayNote(text, on)))).note
        assertEquals(CardText("Your note, last changed on 3 December", "Watch the cloud."), note(" Watch the cloud. ", day("2026-12-03")))
        assertEquals("Your note", note("x", null)?.title)
        assertNull(note("  ", null))
    }

    @Test
    fun moneyIsSpokenInWords() {
        assertEquals(listOf("$1.23 trillion", "CHF 9.87 billion", "$640 million", "$950.00"), listOf("$1.23T", "CHF 9.87B", "$640M", "$950.00").map(TodayCardCopy::spokenMoney))
    }

    // ---- A guess whose results came and went while you were away

    private val may = day("2027-05-02")
    private val spring = TodayQuarterView(
        day("2027-01-01"), day("2027-03-31"), 101e9, 90e9, day("2026-01-01"), day("2026-03-31"), 12.2, day("2027-04-29"),
    )
    private val guessed = seen("MSFT").with(TodayGuess("MSFT", day("2026-12-31"), true, 18.8))
    private fun springCompany(growth: List<Double?> = listOf(18.0, 21.0, 12.2), quarter: TodayQuarterView = spring) =
        company(sales = sales(quarter, null, growth = growth), due = "2027-07-28", out = "2027-04-29T20:00:00Z")

    @Test
    fun aGuessIsStillSettledAfterAMissedQuarter() {
        val outcome = card(springCompany(), may, guessed).outcome!!
        assertEquals("From Oct to Dec you expected more than 19%. It was 21%.", outcome.title)
        assertEquals("You were right. Your guesses stay on this phone.", outcome.text)
    }

    @Test
    fun aGuessThatCanNoLongerBeCheckedSaysSo() {
        val outcome = card(springCompany(growth = listOf(18.0, null, 12.2)), may, guessed).outcome!!
        assertEquals("From Oct to Dec you expected more than 19%.", outcome.title)
        assertTrue(outcome.text, outcome.text.startsWith("We can no longer check this guess here."))
        // The eight numbers do not reach back to it.
        assertEquals(outcome, card(springCompany(growth = listOf(12.2)), may, guessed).outcome)
    }

    /** Away for so long that the newest sales are old too: the card waits for the next ones, and still tells. */
    @Test
    fun aMissedGuessIsToldOnAWaitingCardToo() {
        val card = card(springCompany(), day("2027-07-10"), guessed)
        assertEquals(CardState.Waiting, card.state)
        assertEquals("From Oct to Dec you expected more than 19%. It was 21%.", card.outcome?.title)
    }

    @Test
    fun aGuessThatWasToldIsNotToldAgain() {
        // You saw the winter's sales with your guess on them; then the spring's come.
        val told = guessed.salesSeen("MSFT", day("2026-12-31"), day("2027-01-28"))
        assertEquals("You made no guess this time.", card(springCompany(), may, told).outcome?.title)
        val later = told.salesSeen("MSFT", day("2027-03-31"), may)
        assertEquals("You made no guess this time.", card(springCompany(), may, later).outcome?.title)
        // One that was missed stays while the card tells about the new sales.
        val missed = guessed.salesSeen("MSFT", day("2027-03-31"), may)
        assertEquals("From Oct to Dec you expected more than 19%. It was 21%.", card(springCompany(), may, missed).outcome?.title)
        assertNull(card(springCompany(), may.plusDays(8), missed).outcome)
    }
}
