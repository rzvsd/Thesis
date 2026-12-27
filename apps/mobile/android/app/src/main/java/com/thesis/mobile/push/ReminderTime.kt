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
