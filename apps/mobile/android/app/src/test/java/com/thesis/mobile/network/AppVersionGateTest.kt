package com.thesis.mobile.network

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The update switch (DECISIONS D15): only the server's 426 turns it on, and only a call that worked turns it off. */
class AppVersionGateTest {

    @After
    fun reset() = AppVersionGate.onStatus(200)

    @Test
    fun `the switch is off until the server asks for an update`() {
        assertFalse(AppVersionGate.updateRequired.value)
        for (status in listOf(200, 202, 304, 401, 404, 429, 500, 503)) {
            AppVersionGate.onStatus(status)
            assertFalse("status $status", AppVersionGate.updateRequired.value)
        }
    }

    @Test
    fun `426 turns it on and a failure of another kind leaves it on`() {
        AppVersionGate.onStatus(426)
        assertTrue(AppVersionGate.updateRequired.value)
        for (status in listOf(401, 404, 429, 500, 426)) {
            AppVersionGate.onStatus(status)
            assertTrue("status $status", AppVersionGate.updateRequired.value)
        }
    }

    @Test
    fun `a call that worked turns it off again`() {
        AppVersionGate.onStatus(426)
        AppVersionGate.onStatus(204)
        assertFalse(AppVersionGate.updateRequired.value)
    }

    @Test
    fun `the header is one the front door lets through`() {
        assertEquals("X-App-Version", AppVersionGate.HEADER)
        assertFalse(AppVersionGate.HEADER.lowercase().startsWith("x-thesis-"))
    }
}
