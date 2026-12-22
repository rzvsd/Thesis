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
    fun `notification families read in sentence case`() {
        assertEquals("Earnings preview", AccountCopy.notificationFamily("earnings_preview"))
        assertEquals("War Room", AccountCopy.notificationFamily("earnings_war_room"))
        assertEquals("Filing changes", AccountCopy.notificationFamily("filing_change"))
        assertEquals("Related names", AccountCopy.notificationFamily("cross_name_propagation"))
        assertEquals("Some new family", AccountCopy.notificationFamily("SOME_NEW_FAMILY"))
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
        assertEquals(ONBOARDING_PAGE_COUNT, 5)
    }
}
