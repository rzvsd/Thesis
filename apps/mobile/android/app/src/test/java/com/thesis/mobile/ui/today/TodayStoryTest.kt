package com.thesis.mobile.ui.today

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayNextResults
import com.thesis.mobile.model.TodayQuarterView
import com.thesis.mobile.model.TodaySalesView
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.hypot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which pages the one-minute story has, what they say, and where the names in its orbit stand. */
class TodayStoryTest {

    private val zone = ZoneId.of("Europe/Bucharest")
    private val now = Instant.parse("2026-12-23T07:36:00Z")
    private val today = LocalDate.of(2026, 12, 23)

    private fun company(name: String, days: Long? = null, confirmed: Boolean = true, news: List<TodayNewsView> = emptyList(), sales: TodaySalesView? = null) =
        TodayCompanyView(name.uppercase(), name, news = news, nextResults = days?.let { TodayNextResults(today.plusDays(it), confirmed) }, sales = sales)

    private fun event(title: String, days: Long, kind: TodayEventKind = TodayEventKind.Economy, weight: Double = 0.6, tag: String? = title, text: String = "$title text.", at: Instant? = null) =
        TodayEventView(title, kind, today.plusDays(days), at = at, short = title, title = title, text = text, weight = weight, tag = tag, ticker = title.uppercase().takeIf { kind == TodayEventKind.Company })

    private fun page(companies: List<TodayCompanyView> = emptyList(), events: List<TodayEventView> = emptyList()) =
        TodayPage(TodayView(now, null, null, companies, events), now, zone, Fmt(Clock.fixed(now, zone), zone, is24h = true))

    private fun story(companies: List<TodayCompanyView> = emptyList(), events: List<TodayEventView> = emptyList()) = page(companies, events).story()
    private fun List<StoryPage>.kinds() = map { it.kind }
    private fun List<StoryPage>.of(kind: StoryKind) = single { it.kind == kind }

    // ---- Which pages

    @Test
    fun aPageWithNothingToSayIsLeftOut() {
        assertEquals(listOf(StoryKind.Today, StoryKind.Done), story().kinds())
        assertEquals(listOf(StoryKind.Today, StoryKind.Done), story(listOf(company("Apple"))).kinds())
        assertEquals(listOf(StoryKind.Today, StoryKind.Companies, StoryKind.Done), story(listOf(company("Apple", 30))).kinds())
        val events = listOf(event("Fed", 7), event("Prices", 15), event("Jobs", 16))
        assertEquals(listOf(StoryKind.Today, StoryKind.Date, StoryKind.Ahead, StoryKind.Done), story(events = events).kinds())
        val all = listOf(StoryKind.Today, StoryKind.Companies, StoryKind.Date, StoryKind.Ahead, StoryKind.Done)
        assertEquals(all, story(listOf(company("Apple", 30)), events).kinds())
    }

    @Test
    fun aWeekWithOnlyTheDateYouJustReadIsNotToldAgain() {
        assertEquals(listOf(StoryKind.Today, StoryKind.Date, StoryKind.Done), story(events = listOf(event("Fed", 7))).kinds())
    }

    @Test
    fun nobodyIsUpToDateWhileSomethingIsMissing() {
        fun last(vararg more: TodayCompanyView) = story(listOf(company("Apple")) + more).of(StoryKind.Done)
        assertEquals("You are up to date.", last().headline)
        assertTrue((last().art as StoryArt.Done).isWhole)
        val missing = last(company("Nike").copy(pending = true), company("Shell").copy(stale = true))
        assertEquals("That is all we have for now.", missing.headline)
        assertTrue(missing.text, missing.text.startsWith("We are still reading what Nike published. We could not check Shell just now."))
        assertFalse((missing.art as StoryArt.Done).isWhole)
    }

    @Test
    fun theButtonAsksWhatTheNextPageAnswers() {
        val pages = story(listOf(company("Apple", 30), company("Nike", 40)), listOf(event("Fed", 7), event("Prices", 15), event("Jobs", 16)))
        assertEquals(
            listOf("What about my companies?", "What date should I remember?", "And further ahead?", "Finish", "Back to Today"),
            pages.indices.map { questionFor(pages.getOrNull(it + 1)) },
        )
        assertEquals("What about my company?", questionFor(story(listOf(company("Apple", 30)))[1]))
    }

    // ---- 1. Today

    private fun quarter(sales: Double, yearAgo: Double?, growth: Double?) = TodaySalesView(
        "USD", TodayQuarterView(LocalDate.of(2026, 9, 1), LocalDate.of(2026, 11, 30), sales, yearAgo, null, null, growth, today), null, awaiting = false, growth = listOf(growth),
    )
    private val results = listOf(TodayNewsView(true, "published its latest results", Instant.parse("2026-12-22T21:05:00Z")))
    private fun first(sales: TodaySalesView?) = story(listOf(company("Nike", news = results, sales = sales), company("Apple"))).first()

    @Test
    fun onResultsItSaysWhatWasSoldAgainstTheYearBefore() {
        assertEquals("Nike’s results are out.", first(quarter(98.4e9, 81.3e9, 21.0)).headline)
        assertTrue(first(quarter(98.4e9, 81.3e9, 21.0)).text.startsWith("It sold $98.4B from Sep to Nov, against $81.3B a year earlier. That is 21% more."))
        assertTrue(first(quarter(9e9, 10e9, -10.0)).text.contains("That is 10% less."))
        assertTrue(first(quarter(10.02e9, 10e9, 0.2)).text.contains("That is about the same."))
    }

    @Test
    fun withoutAFairComparisonItOnlySaysWhatWasSold() {
        for (sales in listOf(quarter(9e9, null, null), quarter(9e9, 10e9, null))) {
            val text = first(sales).text
            assertTrue(text, text.startsWith("It sold $9.00B from Sep to Nov."))
            assertFalse(text, "year earlier" in text)
        }
    }

    @Test
    fun theDrawingIsTheCompanyTheHeadlineIsAbout() {
        val out = first(quarter(98.4e9, 81.3e9, 21.0))
        assertTrue((out.art as StoryArt.Seal).isNew)
        assertEquals(0, out.hue)
        assertEquals(StoryArt.Numeral("N"), first(null).art)
        val quiet = story(listOf(company("Apple"), company("Nike"))).first()
        assertEquals(StoryArt.Sea, quiet.art)
        assertNull(quiet.hue)
    }

    // ---- 2. Your companies

    @Test
    fun theNearestFourGoAroundTodayAndAFarOneShowsItsMonth() {
        val companies = listOf(company("Far", 46), company("Soon", 22), company("Edge", 45, confirmed = false), company("Later", 100), company("Last", 101), company("None"))
        val page = story(companies).of(StoryKind.Companies)
        val bodies = (page.art as StoryArt.Orbit).bodies
        assertEquals(listOf("Soon", "Edge", "Far", "Later"), bodies.map { it.name })
        assertEquals(listOf("22", "45", "Feb", "Apr"), bodies.map { it.mark })
        assertEquals(listOf(0, 1, 2, 3), bodies.map { it.ring })
        assertEquals("Soon is next.", page.headline)
        assertTrue(page.text, page.text.startsWith("These are the nearest four. The number is days until results."))
        assertTrue(page.text, page.text.endsWith(TodayStoryCopy.ORBIT_SOME_EXPECTED))
        assertEquals("Soon in 22 days, Edge in about 45 days, Far on 7 February, Later on 2 April", page.spoken)
    }

    @Test
    fun companiesOnTheSameDayShareARing() {
        val two = story(listOf(company("Apple", 30), company("Nike", 30), company("Shell", 31))).of(StoryKind.Companies)
        assertEquals("Apple and Nike are next.", two.headline)
        assertEquals(listOf(0, 0, 1), (two.art as StoryArt.Orbit).bodies.map { it.ring })
        val all = story(listOf(company("Apple", 30, false), company("Nike", 30, false), company("Shell", 30, false))).of(StoryKind.Companies)
        assertEquals("Three of your companies should be next.", all.headline)
        assertFalse(all.text, TodayStoryCopy.ORBIT_CLOSER in all.text)
        assertTrue(all.text, all.text.endsWith(TodayStoryCopy.ORBIT_ALL_EXPECTED))
    }

    @Test
    fun aSingleCompanyIsToldInWords() {
        val expected = story(listOf(company("Apple", 36, confirmed = false))).of(StoryKind.Companies)
        assertEquals("Your company", expected.kicker)
        assertEquals("Apple’s next results.", expected.headline)
        assertEquals("We expect them around Thursday 28 January, in about 36 days. The company has not confirmed the date yet.", expected.text)
        assertEquals("They come on Thursday 24 December, tomorrow.", story(listOf(company("Apple", 1))).of(StoryKind.Companies).text)
    }

    @Test
    fun resultsTheHeadlineToldAreNotTheNextOnes() {
        val companies = listOf(company("Apple", 0), company("Nike", 20))
        val pages = story(companies, listOf(event("Apple", 0, TodayEventKind.Company)))
        assertEquals(TodayPageCopy.resultsToday("Apple", true), pages.first().headline)
        assertEquals("Nike is next.", pages.of(StoryKind.Companies).headline)
    }

    // ---- 3. The date to remember

    @Test
    fun theDateIsAHeavyOneThatIsNotFarAway() {
        fun told(vararg events: TodayEventView) = story(events = events.toList()).of(StoryKind.Date).headline
        assertEquals("Small soon.", told(event("Small soon", 5, weight = 0.6), event("Big far", 40, weight = 1.0)))
        assertEquals("Big soon.", told(event("Small soon", 5, weight = 0.4), event("Big soon", 9, weight = 1.0)))
        assertEquals("Davos.", told(event("Davos", 9, TodayEventKind.World), event("Closed", 2, TodayEventKind.Market, weight = 0.9)))
    }

    @Test
    fun withoutAnEconomyOrWorldDateItIsTheNextOneNotToldYet() {
        val companies = listOf(company("Apple", 20), company("Nike", 25))
        val events = listOf(event("Apple", 20, TodayEventKind.Company), event("Nike", 25, TodayEventKind.Company))
        val page = story(companies, events).of(StoryKind.Date)
        assertEquals("Nike.", page.headline)
        assertEquals("17", (page.art as StoryArt.Numeral).text)
        assertEquals(today.plusDays(25), page.reminder!!.day)
    }

    @Test
    fun aLongTextEndsWithAWholeSentence() {
        val long = "The first sentence. The second one is a little longer. The third does not fit any more."
        assertEquals("The first sentence. The second one is a little longer.", wholeSentences(long, 60))
        assertEquals("The first sentence.", wholeSentences(long, 3))
        assertEquals(long, wholeSentences(long, 500))
        assertEquals("The U.S. Steel report comes out.", wholeSentences("The U.S. Steel report comes out. It is long.", 34))
        assertEquals("It rose by 4.25 points", wholeSentences("It rose by 4.25 points", 5))
        assertEquals("", wholeSentences("", 5))
    }

    // ---- 4. Further ahead

    private fun week(vararg events: TodayEventView) = story(events = listOf(event("Soon", 1, weight = 0.9)) + events).of(StoryKind.Ahead)

    @Test
    fun daysInARowAreOnlyToldWhenTheyAre() {
        // 23 December is a Wednesday, so 12 to 16 days later is Monday to Friday.
        assertEquals("The Fed and the US jobs report, on two days in a row.", week(event("Fed", 14, weight = 1.0), event("Jobs", 15, weight = 0.9)).text)
        assertFalse("in a row" in week(event("Fed", 13, weight = 1.0), event("Jobs", 16, weight = 0.9)).text)
        assertFalse("in a row" in week(event("Fed", 14, weight = 1.0)).text)
        // A day without a famous name still says what is on it, in the words and over its column.
        val three = week(event("Fed", 14, weight = 1.0), event("Jobs", 15, weight = 0.9), event("Small", 16, weight = 0.2, tag = null))
        assertEquals("The Fed, the US jobs report and Small, on three days in a row.", three.text)
        assertEquals(listOf("The Fed", "Jobs", "Small"), (three.art as StoryArt.Week).columns.flatMap { it.names })
    }

    @Test
    fun aColumnNamesThreeAndCountsTheRest() {
        val page = week(event("Fed", 14, weight = 1.0), event("Jobs", 14), event("Prices", 14), event("Trade", 14), event("Homes", 14))
        val columns = (page.art as StoryArt.Week).columns
        assertEquals(5, columns.size)
        assertEquals(listOf("The Fed", "Jobs", "+3"), columns[2].names)
        assertEquals(listOf(0f, 0f, 1f, 0f, 0f), columns.map { it.share })
        assertTrue(page.spoken!!, page.spoken!!.startsWith("Wednesday 6 January: "))
    }

    // ---- 5. Done

    @Test
    fun theEndSaysWhatStillComesTodayAndHowManyRemindersAreSet() {
        val events = listOf(event("Prices", 0, at = Instant.parse("2026-12-23T13:30:00Z")), event("Fed", 7), event("Jobs", 16))
        fun text(vararg set: String) = page(events = events).story(set.toSet()).last().text
        assertEquals("Later today: Prices, 15:30.", text())
        assertEquals("Later today: Prices, 15:30. We will remind you of 1 date.", text("Fed"))
        assertEquals("Later today: Prices, 15:30. We will remind you of 2 dates.", text("Fed", "Jobs", "an old one"))
    }

    // ---- The orbit's places

    @Test
    fun noNameInTheOrbitLiesOnAnother() {
        // Units are dp. Names as measured: short, one long line, and two lines at a large font size.
        val short = Size(52f, 17f)
        val long = Size(118f, 34f)
        val large = Size(120f, 48f)
        val rings = listOf(listOf(0), listOf(0, 1), listOf(0, 0), listOf(0, 1, 2), listOf(0, 0, 1), listOf(0, 1, 2, 3), listOf(0, 0, 0, 1), listOf(0, 1, 1, 2), listOf(0, 0, 0, 0))
        val areas = listOf(Size(336f, 300f), Size(388f, 330f), Size(388f, 420f), Size(376f, 280f))
        for (area in areas) for (ring in rings) for (name in listOf(short, long, large)) {
            val disc = if (name == large) 21f else 18f
            val middle = Size(48f, 2 * (6.5f + 5f + name.height.coerceAtMost(24f)))
            val places = placeOrbit(area, disc, List(ring.size) { name }, ring, middle, 5f, 156f)
            val hub = Rect(area.width / 2 - middle.width / 2, area.height / 2 - middle.height / 2, area.width / 2 + middle.width / 2, area.height / 2 + middle.height / 2)
            val things = listOf(hub) + places.flatMap { listOf(it.name, Rect(it.disc, disc)) }
            val which = "$area $ring $name"
            for (i in things.indices) for (j in 0 until i) assertFalse("$which: ${things[i]} on ${things[j]}", things[i].overlaps(things[j]))
            for (box in things) assertTrue("$which: $box is outside", box.left >= 0f && box.top >= 0f && box.right <= area.width + 0.01f && box.bottom <= area.height + 0.01f)
            val centre = Offset(area.width / 2, area.height / 2)
            fun radius(i: Int) = hypot(places[i].disc.x - centre.x, places[i].disc.y - centre.y)
            for (i in 1 until places.size) if (ring[i] > ring[i - 1]) assertTrue(which, radius(i) > radius(i - 1)) else assertEquals(which, radius(i - 1), radius(i), 0.01f)
        }
    }
}
