package com.thesis.mobile.push

import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReminderTimeTest {
    private val day = LocalDate.of(2027, 1, 28)
    private val bucharestMorning = ZonedDateTime.of(2027, 1, 28, 8, 0, 0, 0, ZoneId.of("Europe/Bucharest"))
    private fun at(zone: String) = bucharestMorning.withZoneSameInstant(ZoneId.of(zone))

    @Test
    fun `set in Bucharest it waits for the morning of where the phone is`() {
        assertEquals(Duration.ZERO, ReminderTime.waitFor(day, bucharestMorning))
        assertEquals("one at night in New York", Duration.ofHours(7), ReminderTime.waitFor(day, at("America/New_York")))
        assertEquals("the evening before in Los Angeles", Duration.ofHours(10), ReminderTime.waitFor(day, at("America/Los_Angeles")))
        assertEquals("afternoon in Tokyo: due", Duration.ZERO, ReminderTime.waitFor(day, at("Asia/Tokyo")))
    }

    @Test
    fun `the day after it is dropped`() = assertNull(ReminderTime.waitFor(day, bucharestMorning.plusDays(1)))
}
