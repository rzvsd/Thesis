package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.TodayLandCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * The landscape of dates as numbers and words, without drawing: every day is counted from today (today is 0), a date is
 * a hill, and the picture stops only on days that have something. Pure, so all of it can be tested.
 */

/** A date as a hill. [lane] 0 is the range at the back (world), 1 economy and market, 2 the companies in front. */
data class LandHill(val lane: Int, val from: Int, val to: Int, val weight: Float, val narrow: Boolean)

/** The name over a hill; what happens on the same days shares one. */
data class LandName(val from: Int, val to: Int, val text: String, val lane: Int, val weight: Float, val expected: Boolean)

enum class LandSky { Morning, Afternoon, Night }

/** Everything the picture is drawn from. Two equal scenes look the same, so the drawing is kept while this stays equal. */
data class LandScene(
    val today: LocalDate,
    val sky: LandSky,
    val hills: List<LandHill>,
    val names: List<LandName>,
    /** The days with something on them: their numbers are strong. */
    val busy: Set<Int>,
) {
    private val lanes: List<List<LandHill>> = List(LANES) { lane -> hills.filter { it.lane == lane } }

    fun date(day: Int): LocalDate = today.plusDays(day.toLong())

    fun isWeekend(day: Int): Boolean = date(day).dayOfWeek.let { it == DayOfWeek.SATURDAY || it == DayOfWeek.SUNDAY }

    /** How high the ground of [lane] is at [day], about 0 to 1. Neighbouring hills melt into one ridge. */
    fun height(lane: Int, day: Float): Float {
        var sum = 0f
        for (hill in lanes[lane]) {
            val off = if (day < hill.from) hill.from - day else if (day > hill.to) day - hill.to else 0f
            if (off > REACH) continue
            // Fades out completely on the way, or the ground would have a step where a hill stops being felt.
            val far = off / REACH
            val s = (1f - far * far * far) * hill.weight * ridge(hill, day) * bell(off / if (hill.narrow) NARROW else if (hill.to > hill.from) RIDGE else WIDE)
            sum += s * s * s * s
        }
        return sqrt(sqrt(sum)) + quiet(lane, day)
    }

    /** A date that lasts for days is a ridge, a little higher in the middle, not a table. */
    private fun ridge(hill: LandHill, day: Float): Float {
        val half = (hill.to - hill.from) / 2f
        if (half == 0f) return 1f
        val out = min(1f, abs(day - hill.from - half) / half)
        return 1f - SHOULDER * (1f - cos(out * PI.toFloat())) / 2f
    }

    /** The ground where nothing is planned: calm waves, different in each range. */
    private fun quiet(lane: Int, day: Float): Float = 0.035f * (1f + sin(day * 0.9f + lane * 2.1f))

    companion object {
        const val LANES = 3
        const val WORLD = 0
        const val ECONOMY = 1
        const val COMPANIES = 2
        /** A hill is not felt further away than this many days. */
        private const val REACH = 6f
        private const val WIDE = 1.05f
        private const val NARROW = 0.55f
        private const val RIDGE = 1.35f
        /** How much lower a long ridge is at its first and last day. */
        private const val SHOULDER = 0.12f

        /** A round top with a long foot. */
        private fun bell(z: Float): Float = exp(-z * z) * 0.82f + 0.18f / (1f + z * z * 1.6f)
    }
}

/** What stands under the land about one day. The lists go from the full wording to a shorter one for narrow phones. */
data class LandText(
    val lane: Int?,
    val kind: String,
    val times: List<String>,
    val titles: List<String>,
    val text: String,
    val event: TodayEventView?,
    /** There are figures or points to see besides the text. */
    val hasMore: Boolean,
    val reminder: TodayReminder?,
    /** The other date of this day, as "Also: ...". */
    val also: List<String>,
)

class TodayLand(private val page: TodayPage, private val fmt: Fmt) {
    val today: LocalDate = page.today

    /** Today, and every day ahead on which something begins. */
    val stops: List<Int> =
        (listOf(0) + page.view.events.map { day(it.firstDay(page.zone)) }.filter { it in 0..AHEAD }).distinct().sorted()

    val scene: LandScene = LandScene(today, sky(), hills(), names(), busy())

    fun day(date: LocalDate): Int = ChronoUnit.DAYS.between(today, date).toInt()

    /** What happens on [day]: the reader's companies first, then the tallest hill, as the picture shows them. */
    fun events(day: Int): List<TodayEventView> =
        page.on(scene.date(day)).sortedWith(compareBy({ it.kind != TodayEventKind.Company }, { -weightOf(it) }))

    // ---- Moving

    fun nearest(at: Float): Int = stops.minBy { abs(it - at) }

    /** The stop [way] (1 or -1) from [day]; the last one stays the last. */
    fun step(day: Int, way: Int): Int = stops[(stops.indexOf(nearest(day.toFloat())) + way).coerceIn(stops.indices)]

    /** Where the land comes to rest when it is let go at [at] with [velocity] days a second. */
    fun release(at: Float, velocity: Float): Int = nearest(at + velocity * GLIDE)

    /** The place for a finger that pulls to [raw]: past both ends the land follows only a little. */
    fun held(raw: Float): Float {
        val end = stops.last().toFloat()
        return if (raw < 0f) raw * STRETCH else if (raw > end) end + (raw - end) * STRETCH else raw
    }

    // ---- Words

    /** "Thursday 14 January: JPMorgan results, US producer prices". */
    fun spoken(day: Int): String {
        val name = TodayPageCopy.longDay(scene.date(day))
        val events = events(day)
        return when {
            events.isNotEmpty() -> TodayPageCopy.dayWith(name, events.map { it.title })
            page.lastKnownBefore(scene.date(day)) != null -> TodayPageCopy.noDatesOn(name)
            else -> TodayPageCopy.nothingOn(name)
        }
    }

    /** The words about [day]; [pick] counts through its dates when there is more than one. */
    fun text(day: Int, pick: Int = 0): LandText {
        val events = events(day)
        if (events.isEmpty()) return nothing(day)
        val event = events[pick.mod(events.size)]
        val other = if (events.size > 1) events[(pick + 1).mod(events.size)] else null
        val kind = TodayLandCopy.kind(event.kind)
        return LandText(
            lane = laneIndex(event.kind),
            kind = if (event.confirmed) kind else TodayLandCopy.expected(kind),
            times = times(event, day),
            titles = listOf(event.title, event.short).distinct(),
            text = event.text,
            event = event,
            hasMore = event.figures != null || event.points != null,
            reminder = page.reminder(event),
            also = other?.let { listOf(it.title, it.short).distinct().map(TodayLandCopy::also) }.orEmpty(),
        )
    }

    private fun nothing(day: Int): LandText {
        val next = stops.firstOrNull { it > day }
        val ended = page.lastKnownBefore(scene.date(day))?.let(TodayPageCopy::noDatesAfter)
        return LandText(
            lane = null,
            kind = TodayPageCopy.longDay(scene.date(day)),
            times = listOf(TodayLandCopy.inDays(day)),
            titles = listOf(if (ended == null) TodayLandCopy.NOTHING_TODAY else TodayLandCopy.NO_DATES_TODAY),
            text = when {
                next != null -> listOfNotNull(TodayLandCopy.nextUp(events(next).first().title, next), ended).joinToString(" ")
                ended != null -> ended
                else -> page.lastKnownBefore(scene.date(AHEAD))?.let(TodayLandCopy::nothingUntil) ?: TodayLandCopy.NOTHING_AHEAD
            },
            event = null,
            hasMore = false,
            reminder = null,
            also = emptyList(),
        )
    }

    private fun times(event: TodayEventView, day: Int): List<String> {
        val first = event.firstDay(page.zone)
        val last = event.lastDay(page.zone)
        val date = scene.date(day)
        val time = event.at?.takeIf { event.confirmed && first == date }?.let(fmt::time)
        return when {
            last > date && first < date -> listOf(TodayLandCopy.join(TodayLandCopy.inDays(day), TodayLandCopy.until(last)))
            last > first && day > 0 -> listOf(TodayLandCopy.join(TodayLandCopy.inDays(day), page.whenLong(event)))
            // A market that shuts early does not "come out"; everything else with a time does.
            day == 0 && time != null && event.at <= page.now && event.kind != TodayEventKind.Market -> listOf(TodayLandCopy.cameOut(time))
            day < 2 -> listOf(TodayLandCopy.join(TodayLandCopy.inDays(day), time))
            else -> listOf(TodayPageCopy.longDay(date), TodayLandCopy.shortDay(date)).map { TodayLandCopy.join(TodayLandCopy.inDays(day), it, time) }
        }
    }

    // ---- The picture

    private fun hills(): List<LandHill> = page.view.events.map {
        LandHill(laneIndex(it.kind), day(it.firstDay(page.zone)), day(it.lastDay(page.zone)), weightOf(it), it.kind == TodayEventKind.Market)
    }

    /** One name for all that happens on the same days, the front range first, then the heavier: the tallest hill gets the best place. */
    private fun names(): List<LandName> = page.view.events
        .filter { it.lastDay(page.zone) >= today && tagOf(it) != null }
        .groupBy { day(it.firstDay(page.zone)) to day(it.lastDay(page.zone)) }
        .map { (days, events) ->
            val sorted = events.sortedWith(compareBy({ -laneIndex(it.kind) }, { -weightOf(it) }))
            val lead = sorted.first()
            LandName(days.first, days.second, TodayLandCopy.names(sorted.mapNotNull(::tagOf).distinct()), laneIndex(lead.kind), sorted.maxOf(::weightOf), !lead.confirmed)
        }
        .sortedWith(compareBy({ -it.weight }, { it.from }))

    private fun busy(): Set<Int> = page.view.events.flatMap { day(it.firstDay(page.zone))..day(it.lastDay(page.zone)) }.toSet()

    private fun sky(): LandSky = when (page.now.atZone(page.zone).hour) {
        in MORNING until NOON -> LandSky.Morning
        in NOON until EVENING -> LandSky.Afternoon
        else -> LandSky.Night
    }

    companion object {
        /** The land reaches this many days ahead. */
        const val AHEAD = 46
        /** How far it glides on: the days it would go in this many seconds. */
        private const val GLIDE = 0.18f
        private const val STRETCH = 0.3f
        private const val MORNING = 5
        private const val NOON = 12
        private const val EVENING = 19

        fun laneIndex(kind: TodayEventKind): Int = when (kind) {
            TodayEventKind.World -> LandScene.WORLD
            TodayEventKind.Economy, TodayEventKind.Market -> LandScene.ECONOMY
            TodayEventKind.Company -> LandScene.COMPANIES
        }
    }
}

/**
 * Where the names stand over their hills: straight over their own, or lifted over a neighbour's when the two would touch.
 * A third one in the same place waits unseen. [aim] sets the places for this moment, [ease] lets the names slide there.
 * Works in arrays that live as long as the picture, so a frame allocates nothing.
 */
class LandNameRows(private val count: Int) {
    private val goal = FloatArray(count)
    private val shown = FloatArray(count) { Float.NaN }
    private val seen = FloatArray(count)
    private val visible = BooleanArray(count)
    private val free = BooleanArray(count)
    /** The baseline a name stands on for others to avoid. */
    private val base = FloatArray(count)

    /** Baseline of name [i] measured from the top of its hill, and how much of it is there, 0 to 1. */
    fun offset(i: Int): Float = shown[i]
    fun presence(i: Int): Float = seen[i]
    fun isOut(i: Int): Boolean = !visible[i]

    /**
     * [x] and [half] are the middle and half the width of each name, [foot] the top of its hill, NaN when it is off the
     * picture; one that is [leaving] over the edge gives up its place. The order is the order of importance.
     */
    fun aim(x: FloatArray, half: FloatArray, foot: FloatArray, leaving: BooleanArray, gap: Float, row: Float) {
        for (i in 0 until count) {
            visible[i] = !foot[i].isNaN()
            free[i] = false
            if (!visible[i]) {
                shown[i] = Float.NaN
                continue
            }
            var want = foot[i] - gap
            val over = highestHit(i, want, x, half, row)
            free[i] = over.isNaN()
            if (!free[i]) {
                want = over - row
                free[i] = highestHit(i, want, x, half, row).isNaN()
            }
            if (leaving[i]) free[i] = false
            base[i] = want
            goal[i] = want - foot[i]
            if (shown[i].isNaN()) {
                shown[i] = goal[i]
                seen[i] = if (free[i]) 1f else 0f
            }
        }
    }

    /** The highest of the names before [i] that one on the baseline [want] would touch; NaN when there is none. */
    private fun highestHit(i: Int, want: Float, x: FloatArray, half: FloatArray, row: Float): Float {
        var top = Float.NaN
        for (j in 0 until i) {
            if (!visible[j] || !free[j]) continue
            if (abs(x[i] - x[j]) < half[i] + half[j] && abs(want - base[j]) < row - 0.01f && !(base[j] >= top)) top = base[j]
        }
        return top
    }

    /** Brings every name [share] of the way (0 to 1) to its place. False when all have arrived. */
    fun ease(share: Float): Boolean {
        var moving = false
        for (i in 0 until count) {
            if (!visible[i]) continue
            val there = if (free[i]) 1f else 0f
            shown[i] = closer(shown[i], goal[i], share, 0.3f)
            seen[i] = closer(seen[i], there, share, 0.02f)
            if (shown[i] != goal[i] || seen[i] != there) moving = true
        }
        return moving
    }

    private fun closer(from: Float, to: Float, share: Float, near: Float): Float =
        if (abs(to - from) <= near) to else from + (to - from) * share
}

/** A thing slows down as it arrives: used for the rising ranges. */
internal fun settling(t: Float): Float = 1f - (1f - t.coerceIn(0f, 1f)).pow(3)
