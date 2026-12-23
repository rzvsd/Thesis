package com.thesis.mobile.ui.today

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.PaperLight
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import kotlin.math.abs
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The landscape without its drawing: where it stops, how high its hills are, what it says and where the names stand. */
class TodayLandTest {

    private val zone = ZoneId.of("Europe/Bucharest")
    private val morning = Instant.parse("2026-12-23T07:36:00Z")

    private fun event(id: String, kind: String, start: String, weight: Double, tag: String? = null, confirmed: Boolean = true, extra: String = "") =
        """{"id":"$id","kind":"$kind","start":"$start","short":"$id","title":"$id title","text":"$id text","confirmed":$confirmed,
        "weight":$weight,"tag":${tag?.let { "\"$it\"" }}$extra}"""

    private val prices = event("prices", "economy", "2026-12-23", .62, "Inflation", extra = ""","at":"2026-12-23T13:30:00Z"""")
    private val early = event("early", "market", "2026-12-24", .16, extra = ""","at":"2026-12-24T18:00:00Z"""")
    private val ces = event("ces", "world", "2027-01-06", .75, "CES", extra = ""","end":"2027-01-09"""")
    private val ppi = event("ppi", "economy", "2027-01-14", .4, extra = ""","at":"2027-01-14T13:30:00Z"""")
    private val bank = event("bank", "company", "2027-01-14", .95, "JPMorgan")
    private val fed = event("fed", "economy", "2027-01-27", 1.0, "Fed", extra = ""","at":"2027-01-27T19:00:00Z"""")
    private val software = event("software", "company", "2027-01-27", .95, "Microsoft", confirmed = false)
    private val late = event("late", "company", "2027-02-24", 1.0, "NVIDIA")

    private fun land(vararg events: String, now: Instant = morning): TodayLand {
        val view = TodayParser.parse(JSONObject("""{"data":{"as_of":"$now","companies":[],"events":[${events.joinToString(",")}]}}"""))!!
        val fmt = Fmt(Clock.fixed(now, zone), zone, is24h = true)
        return TodayLand(TodayPage(view, now, zone, fmt), fmt)
    }

    private val all get() = land(prices, early, ces, ppi, bank, fed, software, late)

    // ---- Stops

    @Test
    fun theLandStopsTodayAndWhereSomethingBeginsInTheNextWeeks() {
        assertEquals(listOf(0, 1, 14, 22, 35), all.stops)
        assertEquals(listOf(0), land().stops)
        // On the second day of a show that lasts four, only today is left of it, and today tells about it.
        val during = land(ces, now = Instant.parse("2027-01-07T07:00:00Z"))
        assertEquals(listOf(0), during.stops)
        assertEquals("Today, until 9 January", during.text(0).times.single())
    }

    @Test
    fun stepsStopAtBothEnds() {
        assertEquals(14, all.step(1, 1))
        assertEquals(0, all.step(0, -1))
        assertEquals(35, all.step(35, 1))
        assertEquals(22, all.step(35, -1))
    }

    @Test
    fun aThrowGlidesOnAndAPullPastTheEndsGivesWay() {
        assertEquals(1, all.release(0.4f, 5f))
        assertEquals(14, all.release(2f, 60f))
        assertEquals(35, all.release(34f, 60f))
        assertEquals(0, all.release(1f, -60f))
        assertEquals(-0.3f, all.held(-1f), 0.001f)
        assertEquals(35.6f, all.held(37f), 0.001f)
        assertEquals(12.5f, all.held(12.5f), 0f)
    }

    // ---- Heights

    @Test
    fun aHillIsHighestOnItsDayAndTheMoreItMattersTheHigher() {
        val scene = all.scene
        fun top(lane: Int, day: Int) = scene.height(lane, day.toFloat())
        assertTrue(top(LandScene.COMPANIES, 22) > top(LandScene.COMPANIES, 21) && top(LandScene.COMPANIES, 22) > top(LandScene.COMPANIES, 23))
        assertTrue(top(LandScene.ECONOMY, 35) > top(LandScene.ECONOMY, 0))
        assertTrue(top(LandScene.ECONOMY, 0) > top(LandScene.ECONOMY, 1))
        // A date that lasts is a ridge: high on all its days.
        (14..17).forEach { assertTrue("day $it", top(LandScene.WORLD, it) > 0.6f) }
    }

    @Test
    fun everyRangeHasGroundAndNoRangeHasASteepEdge() {
        listOf(all, land()).forEach { land ->
            for (lane in 0 until LandScene.LANES) {
                var last = land.scene.height(lane, -20f)
                for (i in 1..9000) {
                    val here = land.scene.height(lane, -20f + i / 100f)
                    assertTrue("lane $lane at ${-20f + i / 100f}", here >= 0f && here < 1.15f && abs(here - last) < 0.012f)
                    last = here
                }
            }
        }
    }

    // ---- Words

    @Test
    fun theTextSaysWhatWhenAndHowSure() {
        val sure = all.text(22)
        assertEquals("Your companies", sure.kind)
        assertEquals(listOf("In 22 days, Thursday 14 January", "In 22 days, Thu 14 Jan"), sure.times)
        assertEquals(LandScene.COMPANIES, sure.lane)
        assertEquals("Also: ppi title", sure.also.first())
        assertEquals("In 22 days, Thursday 14 January, 15:30", all.text(22, pick = 1).times.first())
        assertEquals("Also: bank title", all.text(22, pick = 1).also.first())
        assertEquals("bank title", all.text(22, pick = 2).titles.first())
        assertEquals("Your companies, expected", all.text(35).kind)
        assertEquals("In 14 days, 6 to 9 January", all.text(14).times.single())
        assertEquals("US stock market", all.text(1).kind)
        assertEquals("Tomorrow, 20:00", all.text(1).times.single())
    }

    @Test
    fun whatIsOverTodayHasComeOut() {
        assertEquals("Today, 15:30", all.text(0).times.single())
        assertEquals("Came out today at 15:30", land(prices, now = Instant.parse("2026-12-23T14:00:00Z")).text(0).times.single())
        // A market that shut early did not come out.
        assertEquals("Today, 20:00", land(early, now = Instant.parse("2026-12-24T19:00:00Z")).text(0).times.single())
        assertNull(all.text(0).reminder)
        assertEquals("bank", all.text(22).reminder?.id)
    }

    @Test
    fun anEmptyTodayNamesTheNextDate() {
        val quiet = land(early, fed).text(0)
        assertEquals("Nothing planned today", quiet.titles.single())
        assertEquals("The next date is early title, tomorrow.", quiet.text)
        assertNull(quiet.event)
        assertEquals("The next date is fed title, in 35 days.", land(fed).text(0).text)
        assertEquals("There is nothing in the next weeks either.", land().text(0).text)
    }

    @Test
    fun aScreenReaderHearsTheDayAndEverythingOnIt() {
        assertEquals("Thursday 14 January: bank title, ppi title", all.spoken(22))
        assertEquals("Wednesday 23 December, nothing planned", land(fed).spoken(0))
    }

    @Test
    fun theSkyFollowsTheHour() {
        fun sky(at: String) = land(now = Instant.parse(at)).scene.sky
        assertEquals(LandSky.Morning, sky("2026-12-23T03:00:00Z"))
        assertEquals(LandSky.Afternoon, sky("2026-12-23T10:00:00Z"))
        assertEquals(LandSky.Night, sky("2026-12-23T17:00:00Z"))
        assertEquals(LandSky.Night, sky("2026-12-23T01:00:00Z"))
    }

    // ---- Names

    @Test
    fun whatHappensOnOneDaySharesAName() {
        val names = all.scene.names.associateBy { it.from }
        assertEquals(setOf(0, 14, 22, 35, 63), names.keys)
        assertEquals("Microsoft, Fed", names.getValue(35).text)
        assertTrue(names.getValue(35).expected)
        assertEquals("JPMorgan", names.getValue(22).text)
        assertEquals(14 to 17, names.getValue(14).let { it.from to it.to })
        val crowd = land(software, fed, event("a", "company", "2027-01-27", .9, "Apple"), event("b", "company", "2027-01-27", .8, "Tesla"))
        assertEquals("Microsoft, Apple +2", crowd.scene.names.single().text)
    }

    @Test
    fun aNameReadsInEverySkyAlsoInFrontOfTheSun() {
        fun ratio(a: Color, b: Color): Float {
            val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
            return (hi + 0.05f) / (lo + 0.05f)
        }
        for (look in listOf(LandLook.of(InkDark), LandLook.of(PaperLight))) for (sky in LandSky.entries) {
            for (lane in 0 until LandScene.LANES) for (high in 0..4) for (near in 0..4) {
                val ratio = ratio(look.lanes[lane], look.behindWords(sky, high / 4f, near / 4f))
                assertTrue("lane $lane, $sky, $high, $near: $ratio", ratio >= 4.5f)
            }
        }
    }

    @Test
    fun namesNeverTouchAndAThirdOneWaits() {
        val rows = LandNameRows(3)
        val half = floatArrayOf(30f, 30f, 30f)
        val stay = BooleanArray(3)
        fun aim(vararg x: Float) = rows.aim(x, half, floatArrayOf(100f, 104f, 102f), stay, gap = 17f, row = 18f)

        aim(100f, 140f, 120f)
        assertEquals(-17f, rows.offset(0), 0f)
        // Lifted one row over its neighbour: 100 - 17 - 18, seen from its own hill at 104.
        assertEquals(-39f, rows.offset(1), 0.001f)
        assertEquals(listOf(1f, 1f, 0f), (0..2).map(rows::presence))

        // Further apart each slides back to its own hill; it does not jump there.
        aim(100f, 240f, 380f)
        assertEquals(-39f, rows.offset(1), 0.001f)
        assertTrue(rows.ease(0.16f))
        assertTrue(rows.offset(1) > -39f && rows.offset(1) < -17f)
        var frames = 0
        while (rows.ease(0.16f)) frames++
        assertTrue("it comes to rest, after $frames frames", frames in 5..60)
        assertEquals(listOf(-17f, -17f, -17f), (0..2).map(rows::offset))
        assertEquals(1f, rows.presence(2), 0f)
    }

    @Test
    fun aNameThatLeavesThePictureGivesUpItsPlace() {
        val rows = LandNameRows(2)
        val half = floatArrayOf(30f, 30f)
        rows.aim(floatArrayOf(10f, 40f), half, floatArrayOf(100f, 100f), booleanArrayOf(true, false), 17f, 18f)
        assertEquals(0f, rows.presence(0), 0f)
        assertEquals(-17f, rows.offset(1), 0f)
        rows.aim(floatArrayOf(10f, 40f), half, floatArrayOf(Float.NaN, 100f), booleanArrayOf(true, false), 17f, 18f)
        assertTrue(rows.isOut(0))
        assertTrue(!rows.isOut(1))
    }
}
