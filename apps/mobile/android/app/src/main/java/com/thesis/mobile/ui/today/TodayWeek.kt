package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.ui.copy.TodayPageCopy
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters

/** How tall [event]'s hill is, 0 to 1. The server says; an older one does not, so the kind decides. */
fun weightOf(event: TodayEventView): Float = event.weight?.toFloat() ?: when (event.kind) {
    TodayEventKind.Company -> 0.95f
    TodayEventKind.Economy -> 0.55f
    TodayEventKind.World -> 0.6f
    TodayEventKind.Market -> 0.16f
}

/** The event's short name for the landscape and the busiest days; null when it is too small to name. */
fun tagOf(event: TodayEventView): String? =
    event.tag ?: event.short.removeSuffix(" results").takeIf { event.kind == TodayEventKind.Company }

/** What a day is named after: its events with a short name, or else the biggest one. From the top of its bar to the ground. */
fun namesOn(day: DayTile): List<Pair<TodayEventView, String>> {
    val named = day.events.mapNotNull { e -> tagOf(e)?.let { e to it } }
        .ifEmpty { listOfNotNull(day.events.maxByOrNull(::weightOf)?.let { it to it.short }) }
    return named.sortedWith(compareBy({ TodayLand.laneIndex(it.first.kind) }, { weightOf(it.first) })).distinctBy { it.second }
}

/** The busiest of the coming weeks: five weekdays and what is on them (closed markets left out). */
data class BusyWeek(val days: List<DayTile>) {
    val monday: LocalDate get() = days.first().day
    private val full: List<DayTile> get() = days.filter { it.events.isNotEmpty() }

    /** The first day with something on it. */
    val first: LocalDate get() = full.first().day

    /** "Your busiest days are 27 and 28 January." The word "your" only when a followed company is in it. */
    val title: String
        get() {
            val yours = days.any { d -> d.events.any { it.kind == TodayEventKind.Company } }
            val on = full.map { it.day }
            return when {
                on.size > 3 -> TodayPageCopy.busiestWeek(yours, TodayPageCopy.dayMonth(monday))
                on.size == 1 -> TodayPageCopy.busiestDay(yours, TodayPageCopy.dayMonth(on.single()))
                else -> TodayPageCopy.busiestDays(yours, dayList(on))
            }
        }

    /** "Microsoft, Apple and the Fed": what makes it busy, the biggest first. */
    val names: String
        get() = joined(
            days.flatMap(::namesOn)
                .sortedWith(compareBy({ it.first.kind != TodayEventKind.Company }, { -weightOf(it.first) }))
                .map { TodayPageCopy.inSentence(it.second) }.distinct(),
        )

    /** The height of a day's bar, 0 to 1 against the busiest day. */
    fun share(day: DayTile): Float {
        val max = days.maxOf(::load)
        return if (max <= 0f) 0f else load(day) / max
    }

    private fun load(day: DayTile): Float = day.events.sumOf { weightOf(it).toDouble() }.toFloat()

    private fun dayList(on: List<LocalDate>): String {
        val sameMonth = on.all { it.month == on.last().month }
        return joined(on.map { if (sameMonth && it != on.last()) it.dayOfMonth.toString() else TodayPageCopy.dayMonth(it) })
    }

    companion object {
        /** Weeks looked at, after this one. */
        private const val WEEKS = 6

        internal fun joined(words: List<String>): String =
            if (words.size < 2) words.firstOrNull().orEmpty() else words.dropLast(1).joinToString(", ") + " and " + words.last()

        /** Null when nothing is planned in the coming weeks. A week with a followed company's results wins over one without. */
        fun of(events: List<TodayEventView>, today: LocalDate, zone: ZoneId): BusyWeek? {
            val monday = today.with(TemporalAdjusters.next(DayOfWeek.MONDAY))
            return (0 until WEEKS).map { w ->
                BusyWeek(
                    (0L..4L).map { d ->
                        val day = monday.plusDays(7L * w + d)
                        // A week-long meeting counts once, on its first day: otherwise Davos would always win.
                        DayTile(day, events.filter { it.kind != TodayEventKind.Market && it.firstDay(zone) == day })
                    },
                )
            }.filter { week -> week.days.any { it.events.isNotEmpty() } }
                .maxByOrNull { week ->
                    week.days.sumOf { d -> d.events.sumOf { weightOf(it).toDouble() + if (it.kind == TodayEventKind.Company) 1.0 else 0.0 } }
                }
        }
    }
}
