package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.defaultNotificationPreferences
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationDefaultsTest {
    @Test
    fun defaultNotificationPreferences_includeEarningsWarRoom() {
        assertTrue(defaultNotificationPreferences().any { it.type == "earnings_war_room" })
    }

    @Test
    fun defaultNotificationPreferences_includeEveryInboxFamily() {
        // Both write Inbox alerts, so "Turn off this type" on one needs its toggle in You to turn it on again.
        val types = defaultNotificationPreferences().map { it.type }
        assertTrue(types.contains("filing_change"))
        assertTrue(types.contains("cross_name_propagation"))
    }
}
