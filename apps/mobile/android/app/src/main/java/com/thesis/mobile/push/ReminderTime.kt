package com.thesis.mobile.push

import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

/** When a "Remind me" message goes out: at eight in the morning of its day, where the phone is now. */
object ReminderTime {
    private val At: LocalTime = LocalTime.of(8, 0)

    /** How long until the message for [day]; zero once it is due, and null when that day is over here. */
    fun waitFor(day: LocalDate, now: ZonedDateTime): Duration? =
        if (now.toLocalDate() > day) null else Duration.between(now, day.atTime(At).atZone(now.zone)).coerceAtLeast(Duration.ZERO)
}

/**
 * The messages that went out, so that one rings once for its day: a new time zone or a changed clock plans all of them
 * again, and one that is due runs at once. [load] and [save] keep the list on the phone.
 */
class ShownReminders(private val load: () -> Set<String>, private val save: (Set<String>) -> Unit) {
    /** True the first time the reminder [id] for [day] asks: it may ring. */
    fun claim(id: String, day: LocalDate): Boolean = synchronized(Lock) {
        val shown = load()
        val entry = "$day $id"
        if (entry in shown) return@synchronized false
        // By number, not by date: the clock may be set back. A day sorts as text, so the oldest go.
        save((shown + entry).sorted().takeLast(KEPT).toSet())
        true
    }

    /** One for all: several reminders of one morning ring at the same moment, each with its own copy of this class. */
    private object Lock

    private companion object {
        const val KEPT = 200
    }
}
