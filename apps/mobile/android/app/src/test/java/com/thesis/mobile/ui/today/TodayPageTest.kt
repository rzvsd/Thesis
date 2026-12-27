package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The answer of `GET /v1/today`, what the page says from it, and what happens to reminders when dates move. */
class TodayPageTest {

    private val zone = ZoneId.of("Europe/Bucharest")
    private val tuesday = Instant.parse("2026-12-22T18:00:00Z")

    private fun company(ticker: String, name: String, next: String? = null, confirmed: Boolean = false, news: String = "", pending: Boolean = false) =
        """{"ticker":"$ticker","name":"$name","pending":$pending,"news":[$news],"next_results":${next?.let { """{"date":"$it","confirmed":$confirmed}""" }}}"""

    private fun news(kind: String, did: String, at: String) = """{"kind":"$kind","did":"$did","accepted_at":"$at","url":"u"}"""

    private fun event(id: String, kind: String, start: String, extra: String = "") =
        """{"id":"$id","kind":"$kind","start":"$start","short":"$id","title":"$id title","text":"$id text","confirmed":true$extra}"""

    private fun view(companies: List<String> = emptyList(), events: List<String> = emptyList(), nextPart: Int? = null): TodayView =
        TodayParser.parse(
            JSONObject("""{"data":{"as_of":"2026-12-22T17:00:00Z","calendar_until":"2027-06-30","next_part":$nextPart,"companies":[${companies.joinToString(",")}],"events":[${events.joinToString(",")}]}}"""),
        )!!

    private fun page(view: TodayView, now: Instant = tuesday) = TodayPage(view, now, zone, Fmt(Clock.fixed(now, zone), zone, is24h = true))

    private fun TodayLetter.text() = body.joinToString("") { it.text }.trim()

    // ---- Parser

    @Test
    fun aBrokenRowIsLeftOutAndABrokenAnswerIsNull() {
        val read = view(listOf(company("aapl", "Apple"), """{"name":"no ticker"}"""), listOf(event("a", "economy", "2026-12-23"), event("b", "party", "2026-12-23"), event("c", "world", "soon")), nextPart = 1)
        assertEquals(listOf("AAPL"), read.companies.map { it.ticker })
        assertEquals(listOf("a"), read.events.map { it.id })
        assertEquals(1, read.nextPart)
        assertNull(view().nextPart)
        assertNull(TodayParser.parse(JSONObject("""{"error":"x"}""")))
    }

    // ---- Letter

    @Test
    fun resultsLeadOverOtherNews() {
        val letter = page(
            view(
                listOf(
                    company("NVDA", "NVIDIA", news = news("news", "published news", "2026-12-22T15:00:00Z")),
                    company("AAPL", "Apple", news = news("results", "published its latest results", "2026-12-21T21:30:00Z")),
                ),
            ),
        ).letter()
        assertEquals("Apple’s results are out.", letter.headline)
        assertEquals(LetterMood.Results, letter.mood)
        assertTrue(letter.text(), letter.text().startsWith("Apple published its latest results, yesterday at 23:30. NVIDIA published news, today at 17:00."))
    }

    @Test
    fun aQuietDayNamesTheNextResults() {
        val fed = event("Fed", "economy", "2026-12-30", ""","at":"2026-12-30T19:00:00Z"""")
        val letter = page(view(listOf(company("AAPL", "Apple", "2027-01-28")), listOf(fed))).letter()
        assertEquals(TodayPageCopy.QUIET_DAY, letter.headline)
        assertEquals(
            "Your company has not published anything new this week. The next results should be those of Apple, in about 37 days.",
            letter.text(),
        )
        assertEquals("AAPL", letter.dates.single { it.ticker != null }.ticker)
    }

    @Test
    fun aCompanyThatCouldNotBeReadIsNotCalledQuiet() {
        val down = company("KO", "Coca Cola").replace("""pending":false""", """pending":false,"stale":true""")
        val alone = page(view(listOf(down))).letter()
        assertEquals("We could not check Coca Cola just now.", alone.headline)
        assertEquals(TodayPageCopy.TRY_AGAIN_LATER, alone.text())
        val withNews = page(view(listOf(down, company("AAPL", "Apple", news = news("news", "published news", "2026-12-22T15:00:00Z"))))).letter()
        assertEquals("Apple has news.", withNews.headline)
        assertEquals("Apple published news, today at 17:00. We could not check Coca Cola just now.", withNews.text())
    }

    @Test
    fun anOldAnswerDoesNotSayThatNothingWasPublished() {
        // The phone has what was read before, but today's reading failed: something may be out by now.
        val old = TodayCompanyView("AAPL", "Apple", lastResults = Instant.parse("2026-10-28T20:00:00Z"), stale = true)
        val all = view(listOf(company("KO", "Coca Cola")))
        val letter = page(all.copy(companies = all.companies + old)).letter()
        assertEquals("We could not check Apple just now.", letter.headline)
        assertEquals(TodayPageCopy.TRY_AGAIN_LATER, letter.text())
    }

    @Test
    fun withoutAResultsDateItNamesTheNextDate() {
        val fed = event("Fed", "economy", "2026-12-30", ""","at":"2026-12-30T19:00:00Z"""")
        val letter = page(view(listOf(company("AAPL", "Apple")), listOf(fed))).letter()
        assertTrue(letter.text(), letter.text().endsWith("The next date to know is Wednesday 30 December: Fed title."))
        assertEquals("Fed", letter.dates.single { it.eventId != null }.eventId)
    }

    @Test
    fun aBigDateLaterTodayLeadsAndIsGoneOnceItPasses() {
        fun fed(weight: Double) = event("Fed", "economy", "2026-12-22", ""","at":"2026-12-22T19:00:00Z","weight":$weight""")
        val v = view(listOf(company("AAPL", "Apple")), listOf(fed(1.0)))
        assertEquals("Today: Fed title.", page(v).letter().headline)
        assertEquals(TodayPageCopy.QUIET_DAY, page(v, Instant.parse("2026-12-22T19:01:00Z")).letter().headline)
        // A small one is only in the text and the landscape.
        val small = page(view(listOf(company("AAPL", "Apple")), listOf(fed(0.5)))).letter()
        assertEquals(TodayPageCopy.QUIET_DAY, small.headline)
        assertTrue(small.text(), small.text().endsWith("Later today, at 21:00: Fed title."))
    }

    @Test
    fun theLastLineSaysWhatIsStillToCome() {
        val v = view(events = listOf(event("Fed", "economy", "2026-12-22", ""","at":"2026-12-22T19:00:00Z"""")))
        assertEquals("Later today: Fed title, 21:00.", page(v).ending())
        assertEquals(TodayPageCopy.THAT_IS_ALL, page(v, Instant.parse("2026-12-22T19:01:00Z")).ending())
    }

    @Test
    fun theMarketLineIsInTheReadersTime() {
        fun at(moment: String) = page(view(), Instant.parse(moment)).market()
        assertEquals("US market opens at 16:30", at("2026-12-22T08:00:00Z"))
        assertEquals("US market open until 23:00", at("2026-12-22T18:00:00Z"))
        assertEquals(TodayPageCopy.MARKET_CLOSED_TODAY, at("2026-12-22T21:30:00Z"))
        // It closes three hours early on 24 December, and stays closed on Christmas Day.
        assertEquals("US market open until 20:00", at("2026-12-24T16:00:00Z"))
        assertEquals(TodayPageCopy.MARKET_CLOSED, at("2026-12-25T16:00:00Z"))
    }

    // ---- Days and calendar

    @Test
    fun aTimeCountsInTheReadersZone() {
        // 23:30 in London is the next day in Bucharest.
        val v = view(events = listOf(event("late", "economy", "2026-12-28", ""","at":"2026-12-28T23:30:00Z"""")))
        assertEquals(listOf("late"), page(v).on(LocalDate.of(2026, 12, 29)).map { it.id })
        assertTrue(page(v).on(LocalDate.of(2026, 12, 28)).isEmpty())
    }

    @Test
    fun onAWeekendTheDaysStartOnMonday() {
        val saturday = page(view(), Instant.parse("2026-12-26T10:00:00Z"))
        assertEquals(LocalDate.of(2026, 12, 28), saturday.ranges().first().days.first())
        assertEquals(listOf("21 Dec to 1 Jan", "4 Jan to 15 Jan", "18 Jan to 29 Jan"), page(view()).ranges().map { it.label })
    }

    @Test
    fun aLongEventCoversItsDaysUnlessItsLaneIsTaken() {
        val ces = event("ces", "world", "2027-01-06", ""","end":"2027-01-09"""")
        val range = page(view(events = listOf(ces))).ranges()[1]
        assertEquals(listOf(Triple(2, 2, 3)), range.boxes.map { Triple(it.lane, it.row, it.span) })
        val crowded = page(view(events = listOf(ces, event("x", "world", "2027-01-07")))).ranges()[1]
        assertEquals(listOf(1, 1), crowded.boxes.map { it.span })
    }

    @Test
    fun expectedDatesSaySo() {
        val v = view(events = listOf(event("results:AAPL", "company", "2027-01-28").replace("\"confirmed\":true", "\"confirmed\":false"), event("Davos", "world", "2027-01-18", ""","end":"2027-01-22"""")))
        val p = page(v)
        assertEquals("Expected Thursday 28 January", p.whenLong(p.event("results:AAPL")!!))
        assertEquals("18 to 22 January", p.whenLong(p.event("Davos")!!))
    }

    @Test
    fun aLateEventIsNeverOverBeforeItBegins() {
        // 14:00 in New York on the second day; for a reader far to the east that is already the day after its last one.
        val fed = event("Fed", "economy", "2027-01-26", ""","end":"2027-01-27","at":"2027-01-27T19:00:00Z"""")
        val tokyo = ZoneId.of("Asia/Tokyo")
        val read = view(events = listOf(fed)).events.single()
        assertEquals(LocalDate.of(2027, 1, 28), read.firstDay(tokyo))
        assertEquals(read.firstDay(tokyo), read.lastDay(tokyo))
    }

    @Test
    fun theBusiestDaysAreYoursWhenACompanyIsInThem() {
        val events = listOf(
            event("results:MSFT", "company", "2027-01-27", ""","weight":0.95,"tag":"Microsoft""""),
            event("Fed", "economy", "2027-01-27", ""","weight":1.0,"tag":"Fed""""),
            event("results:AAPL", "company", "2027-01-28", ""","weight":0.95,"tag":"Apple""""),
            event("Jobs", "economy", "2027-01-08", ""","weight":0.85,"tag":"Jobs""""),
        )
        val busy = page(view(events = events)).busyWeek()!!
        assertEquals("Your busiest days are 27 and 28 January.", busy.title)
        assertEquals("Microsoft, Apple and the Fed", busy.names)
        assertEquals(LocalDate.of(2027, 1, 27), busy.first)
        assertEquals(1f, busy.share(busy.days[2]))
        assertEquals(0f, busy.share(busy.days[0]))
        assertEquals("The busiest day is 8 January.", page(view(events = listOf(events.last()))).busyWeek()!!.title)
        assertNull(page(view()).busyWeek())
    }

    // ---- Cards

    @Test
    fun aCardCountsTheDaysToResults() {
        val cards = page(view(listOf(company("AAPL", "Apple", "2027-01-28"), company("JPM", "JPMorgan", "2027-01-14", confirmed = true), company("NEW", "New", pending = true)))).cards()
        assertEquals(listOf("JPMorgan", "Apple", "New"), cards.map { it.name })
        assertEquals("23" to "days", cards[0].count to cards[0].countCaption)
        assertTrue(cards[0].next, cards[0].next.endsWith("The company has confirmed it."))
        assertNull(cards[2].count)
        assertEquals("results:JPM", cards[0].reminder?.id)
    }

    // ---- Reminders

    private val today = LocalDate.of(2026, 12, 22)
    private fun saved(id: String, day: String) = TodayReminder(id, LocalDate.parse(day), "t", "x")

    @Test
    fun aReminderFollowsItsDate() {
        val v = view(listOf(company("AAPL", "Apple", "2027-01-29", confirmed = true)), listOf(event("Fed", "economy", "2026-12-30")))
        val next = TodayReminders.follow(listOf(saved("results:AAPL", "2027-01-28"), saved("Fed", "2026-12-30"), saved("far", "2027-05-01")), v, today, zone)
        assertEquals(listOf("2027-01-29", "2026-12-30", "2027-05-01"), next.map { it.day.toString() })
        assertEquals("Apple results", next[0].title)
    }

    @Test
    fun aReminderGoesWhenItHasNoUseAnyMore() {
        // Results came early (the date is now next quarter's), the company is not followed any more, the day is over.
        val v = view(listOf(company("AAPL", "Apple", "2027-04-29")))
        val gone = listOf(saved("results:AAPL", "2027-01-28"), saved("results:MSFT", "2027-01-27"), saved("Fed", "2026-12-21"))
        assertTrue(TodayReminders.follow(gone, v, today, zone).isEmpty())
    }

    @Test
    fun aReminderThatRangTodayDoesNotMarkTheNextDate() {
        val rang = listOf(saved("results:AAPL", "2026-12-22"))
        assertEquals(rang, TodayReminders.follow(rang, view(listOf(company("AAPL", "Apple", "2027-03-22"))), today, zone))
        assertFalse("results:AAPL" in TodayReminders.shown(rang, today))
    }

    // ---- After the last date we know

    private val julyFirst = Instant.parse("2027-07-01T09:00:00Z")

    private fun page2027(events: List<String> = emptyList(), companies: List<String> = listOf(company("AAPL", "Apple"))) =
        page(view(companies, events), julyFirst)

    /** The list of economy and world dates ends on 30 June 2027; the Fed goes on. */
    @Test
    fun whereOurDatesEndWeSayThatWeHaveNoneNotThatNothingIsPlanned() {
        val page = page2027()
        val none = "We have no economy or world dates after 30 June."
        assertTrue(page.letter().text(), page.letter().text().endsWith(none))
        assertEquals("That is all we know for today.", page.ending())
        val land = TodayLand(page, Fmt(Clock.fixed(julyFirst, zone), zone, is24h = true))
        assertEquals("No dates for today" to none, land.text(0).run { titles.last() to text })
        assertEquals("Thursday 1 July, we have no dates", land.spoken(0))
        val end = page.story().last()
        assertEquals("That is all we have for now.", end.headline)
        assertTrue(end.text, none in end.text)
        assertFalse((end.art as StoryArt.Done).isWhole)
        assertEquals("No dates to show right now.", page2027(companies = emptyList()).letter().headline)
    }

    @Test
    fun aCompanysDateIsStillToldAfterThem() {
        val page = page2027(listOf(event("results:AAPL", "company", "2027-07-29")))
        val land = TodayLand(page, Fmt(Clock.fixed(julyFirst, zone), zone, is24h = true))
        assertEquals("The next date is results:AAPL title, in 28 days. We have no economy or world dates after 30 June.", land.text(0).text)
    }

    @Test
    fun theWeeksBeforeTheEndSayHowFarWeKnow() {
        val june = Instant.parse("2027-06-10T09:00:00Z")
        val page = page(view(), june)
        val land = TodayLand(page, Fmt(Clock.fixed(june, zone), zone, is24h = true))
        assertEquals("Nothing planned today", land.text(0).titles.last())
        assertEquals("There is nothing until 30 June. We have no economy or world dates after that.", land.text(0).text)
        assertEquals("That is all for today.", page.ending())
        // Far from the end nothing changes.
        val now = TodayLand(page(view()), Fmt(Clock.fixed(tuesday, zone), zone, is24h = true))
        assertEquals("There is nothing in the next weeks either.", now.text(0).text)
    }
}
