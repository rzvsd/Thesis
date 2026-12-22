package com.thesis.mobile.ui.today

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
        assertTrue(letter.text(), letter.text().startsWith("Apple published its latest results yesterday. NVIDIA published news today."))
    }

    @Test
    fun aQuietDayNamesTheNextDates() {
        val letter = page(
            view(listOf(company("AAPL", "Apple", "2027-01-28")), listOf(event("Fed", "economy", "2026-12-30", ""","at":"2026-12-30T19:00:00Z""""))),
        ).letter()
        assertEquals(TodayPageCopy.QUIET_DAY, letter.headline)
        assertEquals(
            "Your company has not published anything new this week. The next date to know is Wednesday 30 December: Fed title. " +
                "Then Apple should show its results around Thursday 28 January.",
            letter.text(),
        )
        assertEquals("Fed", letter.dates.single { it.eventId != null }.eventId)
    }

    @Test
    fun aDateLaterTodayLeadsAndIsGoneOnceItPasses() {
        val v = view(listOf(company("AAPL", "Apple")), listOf(event("Fed", "economy", "2026-12-22", ""","at":"2026-12-22T19:00:00Z"""")))
        assertEquals("Today: Fed title.", page(v).letter().headline)
        assertEquals(TodayPageCopy.QUIET_DAY, page(v, Instant.parse("2026-12-22T19:01:00Z")).letter().headline)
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
        assertEquals(LocalDate.of(2026, 12, 28), saturday.tiles().first().day)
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

    // ---- Cards and story

    @Test
    fun aCardCountsTheDaysToResults() {
        val cards = page(view(listOf(company("AAPL", "Apple", "2027-01-28"), company("JPM", "JPMorgan", "2027-01-14", confirmed = true), company("NEW", "New", pending = true)))).cards()
        assertEquals(listOf("JPMorgan", "Apple", "New"), cards.map { it.name })
        assertEquals("23" to "days to results", cards[0].count to cards[0].countCaption)
        assertTrue(cards[0].next, cards[0].next.endsWith("The company has confirmed it."))
        assertNull(cards[2].count)
        assertEquals("results:JPM", cards[0].reminder?.id)
    }

    @Test
    fun theStorySkipsCardsItHasNothingFor() {
        assertEquals(listOf(StoryStep.News, StoryStep.Dates, StoryStep.Done), page(view()).steps())
        assertEquals(StoryStep.entries.toList(), page(view(listOf(company("AAPL", "Apple")), listOf(event("Fed", "economy", "2026-12-23")))).steps())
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
}
