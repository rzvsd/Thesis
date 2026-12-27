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

    /** R-3: every change of zone or clock plans it again, and the app may have been closed in between. */
    @Test
    fun `it rings once for its day`() {
        var disk = emptySet<String>()
        fun phone() = ShownReminders(load = { disk }, save = { disk = it })
        assertEquals(listOf(true, false, false, false, false, false), List(6) { phone().claim("AAPL", day) })
        assertEquals("another company", true, phone().claim("MSFT", day))
        assertEquals("its date moved", true, phone().claim("AAPL", day.plusDays(7)))
        repeat(300) { phone().claim("X$it", day.plusDays(8)) }
        assertEquals("the list does not grow for ever", 200, disk.size)
    }

    /** Several of one morning ring at the same moment, each on its own thread. */
    @Test
    fun `reminders of one moment are all remembered`() {
        var disk = emptySet<String>()
        val threads = List(8) { n ->
            Thread { ShownReminders(load = { disk.also { Thread.sleep(2) } }, save = { disk = it }).claim("X$n", day) }
        }
        threads.forEach { it.start() }
        threads.forEach { it.join() }
        assertEquals(8, disk.size)
    }

    @Test
    fun `the day after it is dropped`() = assertNull(ReminderTime.waitFor(day, bucharestMorning.plusDays(1)))
}
