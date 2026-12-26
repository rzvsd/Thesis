package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.navigation.Destination
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EntryEdgesTest {
    @Test
    fun `the second tap of a double tap is dropped, a later tap counts`() {
        // The finger can be down before the page arrives.
        assertTrue(isArrivalTap(downMillis = 990, arrivedMillis = 1_000, windowMillis = 300))
        assertTrue(isArrivalTap(downMillis = 1_120, arrivedMillis = 1_000, windowMillis = 300))
        assertFalse(isArrivalTap(downMillis = 1_300, arrivedMillis = 1_000, windowMillis = 300))
    }

    @Test
    fun `only pages that reach the phone's buttons get the strip`() {
        assertTrue(hasButtonStrip(Destination.You, overBottomBar = false))
        assertFalse(hasButtonStrip(Destination.Today, overBottomBar = true))
        assertFalse(hasButtonStrip(Destination.TodayStory, overBottomBar = false))
        assertFalse(hasButtonStrip(Destination.CompanyStories, overBottomBar = false))
    }
}
