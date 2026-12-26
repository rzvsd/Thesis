package com.thesis.mobile.ui.navigation

import com.thesis.mobile.model.AlertLedgerItemView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** "MSFT: 2 of your 3 checks hold": a filing_change alert without a filing. Both taps open the company at the checks. */
class ChecksAlertRouteTest {

    private val page = Destination.Name("MSFT", anchor = Destination.Name.ANCHOR_CHECKS)

    private fun alert(reason: String, route: String = "names") = AlertLedgerItemView(
        id = "a", notificationType = "filing_change", category = "earnings", route = route,
        title = "MSFT: 2 of your 3 checks hold", body = "", reasonCode = reason, reasonText = "", deliveryState = "sent",
        ticker = "msft", createdAt = "2026-10-29T20:05:00Z", updatedAt = "2026-10-29T20:05:00Z",
    )

    @Test
    fun `the notification opens the company at the checks`() {
        val route = DeepLinkRouter.route(
            LaunchTarget(tab = "names", notificationType = "filing_change", ticker = "MSFT", reasonCode = "checks_result"),
        )!!
        assertEquals(ShellTab.Names, route.tab)
        assertEquals(page, route.push)
    }

    @Test
    fun `the row in Alerts opens it too, whatever route the server sends`() {
        for (route in listOf("names", "inbox", "research", "")) {
            assertEquals(route, page, DeepLinkRouter.routeAlert(alert("checks_result", route)).push)
        }
        assertTrue(DeepLinkRouter.alertHasDestination(alert("checks_result", "inbox")))
    }

    @Test
    fun `an ordinary new report goes where it went`() {
        assertNull(DeepLinkRouter.routeAlert(alert("new_filing")).push)
        assertNull(DeepLinkRouter.route(LaunchTarget(tab = "names", notificationType = "filing_change", ticker = "MSFT"))!!.push)
    }
}
