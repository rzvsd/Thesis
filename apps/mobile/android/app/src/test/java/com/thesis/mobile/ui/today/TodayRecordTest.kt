package com.thesis.mobile.ui.today

import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.model.companyNoteKey
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** What the phone keeps for Today: when a visit starts and ends, and that nothing is lost on the way to storage. */
class TodayRecordTest {

    private val monday = Instant.parse("2026-12-21T08:00:00Z")
    private val tuesday = Instant.parse("2026-12-22T08:00:00Z")
    private val zone = ZoneId.of("Europe/Bucharest")

    private fun view(vararg news: String) = TodayView(
        asOf = null, calendarUntil = null, nextPart = null, events = emptyList(),
        companies = listOf(
            TodayCompanyView(
                ticker = "AAPL", name = "Apple", pending = false, news = news.map { TodayNewsView(false, "told investors something", Instant.parse(it)) },
                lastResults = null, nextResults = null, keyNumbers = null,
            ),
        ),
    )

    private fun saved(record: TodayRecord): TodayRecord = TodayRecord.fromJson(JSONObject(record.toJson().toString()))

    @Test
    fun theFirstVisitHasNoLastOne() {
        val first = TodayRecord().come(monday)
        assertNull(first.memory.lookedAt)
        assertNull(first.leave(view(), monday.plusSeconds(60)).memory.lookedAt)
    }

    @Test
    fun theNextVisitKnowsWhenTheLastOneEnded() {
        val next = saved(TodayRecord().come(monday).leave(view("2026-12-20T20:00:00Z"), monday.plusSeconds(60))).come(tuesday)
        assertEquals(monday.plusSeconds(60), next.memory.lookedAt)
        assertEquals(2, next.memory.seenNews.size)
    }

    @Test
    fun aShortBreakIsTheSameVisitAlsoWhenTheAppStartsAnew() {
        val second = TodayRecord().come(monday.minusSeconds(60)).leave(view(), monday).come(tuesday)
        val back = saved(second.leave(view(), tuesday.plusSeconds(60))).come(tuesday.plusSeconds(600))
        assertEquals(monday, back.memory.lookedAt)
        // After a longer one, the second visit is the last.
        assertEquals(tuesday.plusSeconds(60), saved(back.leave(view(), tuesday.plusSeconds(60))).come(tuesday.plusSeconds(7200)).memory.lookedAt)
    }

    @Test
    fun comingTwiceChangesNothing() {
        val once = TodayRecord().come(monday.minusSeconds(60)).leave(view(), monday).come(tuesday)
        assertEquals(once, once.come(tuesday.plusSeconds(1)))
    }

    @Test
    fun passingByIsNotALook() {
        val seen = saved(TodayRecord().come(monday).leave(view(), monday.plusSeconds(60)))
        // A notification opens another tab: the app starts on Today and is gone from it at once.
        val news = view("2026-12-22T07:00:00Z")
        val passed = saved(seen.come(tuesday).leave(news, tuesday.plusMillis(300)))
        val next = passed.come(tuesday.plusSeconds(3600))
        assertEquals(monday.plusSeconds(60), next.memory.lookedAt)
        assertEquals(true, next.memory.isUnseen(news.companies.single(), news.companies.single().news.single()))
        // Leaving another tab, or the app, without Today on screen changes nothing.
        assertEquals(passed, passed.leave(news, tuesday.plusSeconds(3600)))
    }

    @Test
    fun everythingSurvivesTheStorage() {
        val memory = TodayMemory(
            seenSales = mapOf("AAPL" to SeenSales(LocalDate.parse("2026-09-26"), LocalDate.parse("2026-10-30"))),
            guesses = listOf(TodayGuess("MSFT", LocalDate.parse("2026-12-31"), more = false, baseline = -3.4)),
        )
        val record = TodayRecord(memory).come(monday.minusSeconds(60)).leave(view("2026-12-20T20:00:00Z"), monday).come(tuesday)
        assertEquals(monday, record.memory.lookedAt)
        // Only when it came on screen is not kept: the app that starts anew has just come.
        assertEquals(record.copy(since = null), saved(record))
        assertEquals(TodayRecord(), saved(TodayRecord()))
    }

    @Test
    fun aCardShowsTheNoteOnTheCompanyBeforeOneOnAReport() {
        fun note(id: String, ticker: String?, text: String, at: String?) = NoteTrailEntry(id, ticker, text, at, null, null)
        val notes = todayNotes(
            listOf(
                note("r2", "AAPL", "On the newest report", "2026-12-20T10:00:00Z"),
                note(companyNoteKey("AAPL"), "AAPL", "On Apple", "2026-12-10T23:30:00+00:00"),
                note("r1", "msft", "On a report", null),
                note("r0", null, "Nobody knows on what", null),
                note("r3", "JPM", "  ", null),
            ),
            zone,
        )
        assertEquals(
            mapOf("AAPL" to TodayNote("On Apple", LocalDate.parse("2026-12-11")), "MSFT" to TodayNote("On a report", null)),
            notes,
        )
    }
}
