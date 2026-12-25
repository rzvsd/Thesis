package com.thesis.mobile.ui.screens

import com.thesis.mobile.ui.components.legalPageUrl
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.format.Fmt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId

/** The rules behind the account screens (WP-G): the delete gate, captions, copy. */
class AccountRulesTest {

    // ---- Delete gate ---------- --------------------------------------------------------------------------------

    @Test
    fun `delete is confirmed only by the exact word`() {
        assertTrue(deleteConfirmed("DELETE"))
        assertTrue(deleteConfirmed("  DELETE "))
        assertFalse(deleteConfirmed("delete"))
        assertFalse(deleteConfirmed("DELET"))
        assertFalse(deleteConfirmed(""))
    }

    // ---- Captions and links ---------------------------------------------------------------------------------------

    @Test
    fun `quiet-until shows a future time and date, nothing once it has passed`() {
        val zone = ZoneId.of("UTC")
        val now = Instant.parse("2026-11-25T12:00:00Z")
        val fmt = Fmt(Clock.fixed(now, zone), zone, is24h = true)
        assertEquals("14:30, 25 Nov", quietUntilLabel("2026-11-25T14:30:00Z", fmt, now, zone))
        assertNull(quietUntilLabel("2026-11-25T11:00:00Z", fmt, now, zone))
        assertNull(quietUntilLabel("not a time", fmt, now, zone))
    }

    @Test
    fun `every kind of alert has one plain name and says what its switch sends`() {
        assertEquals("Results coming up", AccountCopy.notificationFamily("earnings_preview"))
        assertEquals("Results day", AccountCopy.notificationFamily("earnings_war_room"))
        assertEquals("New report", AccountCopy.notificationFamily("filing_change"))
        assertEquals("Related companies", AccountCopy.notificationFamily("cross_name_propagation"))
        assertEquals("Price against the story", AccountCopy.notificationFamily("contrarian_alert"))
        assertEquals("The thesis changed", AccountCopy.notificationFamily("thesis_drift"))
        assertEquals("Warning line crossed", AccountCopy.notificationFamily("kill_switch"))
        assertEquals("Morning markets", AccountCopy.notificationFamily("market_pulse_ready"))
        assertEquals("Your week", AccountCopy.notificationFamily("weekly_digest"))
        assertEquals("Some new family", AccountCopy.notificationFamily("SOME_NEW_FAMILY"))
        assertNull(AccountCopy.notificationFamilyHow("SOME_NEW_FAMILY"))
        // The types Settings lists (mergeNotificationPreferences): no two share a name, and each says what it sends.
        val types = listOf(
            "earnings_preview", "earnings_war_room", "contrarian_alert", "kill_switch", "freshness_decay",
            "morning_exception_briefing", "cross_name_propagation", "weekly_digest", "market_pulse_ready", "filing_change",
        )
        assertEquals(types.size, types.map(AccountCopy::notificationFamily).distinct().size)
        assertTrue(types.all { AccountCopy.notificationFamilyHow(it) != null })
        // Switches of kinds the server sends to nobody are not offered.
        assertEquals(setOf("market_pulse_ready", "earnings_preview", "cross_name_propagation"), AccountCopy.NOT_SENT)
        assertTrue(types.containsAll(AccountCopy.NOT_SENT))
    }

    @Test
    fun `legal pages hang off the API base`() {
        assertEquals("https://api.test/v1/legal/terms", legalPageUrl(" https://api.test/v1/ ", "terms"))
        assertEquals("https://api.test/legal/privacy", legalPageUrl("https://api.test", "privacy"))
    }

    @Test
    fun `onboarding cascade runs each element in order and ends at rest`() {
        assertEquals(0f, cascadeAt(0f, 0), 1e-6f)
        assertEquals(1f, cascadeAt(1f, 3), 1e-6f)
        // Part-way, an earlier element is always further along than a later one.
        val mid = 0.4f
        assertTrue(cascadeAt(mid, 0) > cascadeAt(mid, 1))
        assertTrue(cascadeAt(mid, 1) > cascadeAt(mid, 3))
        assertEquals(ONBOARDING_PAGE_COUNT, 4)
    }
}
