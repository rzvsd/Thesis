package com.thesis.mobile.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppLockTest {
    private val memory = object : AppLockMemory {
        override var isAppLocked = false
        override var appLeftAt: LeftAt? = null
    }
    private var clock = 1_000_000_000L
    private var boot = 50_000_000L
    /** A new one each time, as after a closed app: only [memory] is kept. */
    private fun lock() = AppLock(memory) { LeftAt(clock, boot) }
    private fun wait(minutes: Int) {
        clock += minutes * 60_000L
        boot += minutes * 60_000L
    }

    @Test
    fun `asks after five minutes away, not before`() {
        assertFalse(lock().mustAsk())
        lock().left()
        wait(4)
        assertFalse(lock().mustAsk())
        wait(1)
        assertTrue(lock().mustAsk())
        lock().unlocked()
        assertFalse(lock().mustAsk())
    }

    @Test
    fun `closing the question and opening the app again asks again`() {
        lock().left()
        wait(6)
        repeat(3) {
            assertTrue(lock().mustAsk())
            lock().left()
        }
        lock().unlocked()
        lock().left()
        wait(1)
        assertFalse(lock().mustAsk())
    }

    @Test
    fun `a clock set back does not open it`() {
        lock().left()
        wait(10)
        clock -= 60 * 60_000L
        assertTrue("before the time it was left", lock().mustAsk())
        lock().unlocked()
        lock().left()
        wait(10)
        clock -= 8 * 60_000L
        assertTrue("the time since the start of the phone cannot be set", lock().mustAsk())
    }

    @Test
    fun `a phone that was started again asks`() {
        lock().left()
        wait(1)
        boot = 60_000L
        assertTrue(lock().mustAsk())
    }
}
