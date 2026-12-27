package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.navigation.Destination
import org.junit.Assert.assertEquals
import org.junit.Test

class DeepDiveBuildGateTest {

    @Test
    fun nothingBuildingStartsTheRequestedName() {
        assertEquals(
            DeepDiveStartDecision.Start(DeepDiveKey("AAPL")),
            decideDeepDiveStart(DeepDiveKey.of(" aapl ", null), isRunning = false, running = DeepDiveKey("MSFT"), top = Destination.Research)
        )
    }

    @Test
    fun aDoubleTapDuringThePushDoesNothing() {
        assertEquals(
            DeepDiveStartDecision.ShowRunning(DeepDiveKey("AAPL"), alreadyShowing = true, replaceTop = false, message = null),
            decideDeepDiveStart(DeepDiveKey("AAPL"), isRunning = true, running = DeepDiveKey("AAPL"), top = Destination.DeepDiveRunning("AAPL"))
        )
    }

    @Test
    fun theSameNameFromElsewherePushesItsRunningEntryAgain() {
        assertEquals(
            DeepDiveStartDecision.ShowRunning(DeepDiveKey("AAPL"), alreadyShowing = false, replaceTop = false, message = null),
            decideDeepDiveStart(DeepDiveKey.of("aapl", null), isRunning = true, running = DeepDiveKey("AAPL"), top = Destination.Name("AAPL"))
        )
    }

    @Test
    fun anotherNameShowsTheRunningBuildAndSaysWhy() {
        assertEquals(
            DeepDiveStartDecision.ShowRunning(
                DeepDiveKey("AAPL"),
                alreadyShowing = false,
                replaceTop = false,
                message = "The AAPL Deep Dive is still being written. Start MSFT when it is ready."
            ),
            decideDeepDiveStart(DeepDiveKey("MSFT"), isRunning = true, running = DeepDiveKey("AAPL"), top = Destination.Names)
        )
    }

    @Test
    fun aRetryOrLinkEntryForAnotherNameIsReplacedByTheRunningOne() {
        // A Retry on MSFT's failed entry, or a research link that just pushed DeepDiveRunning(MSFT), while AAPL builds:
        // that entry would otherwise say "no longer running" and offer a Retry that starts a second job.
        assertEquals(
            DeepDiveStartDecision.ShowRunning(
                DeepDiveKey("AAPL"),
                alreadyShowing = false,
                replaceTop = true,
                message = stillBuildingMessage(DeepDiveKey("AAPL"), DeepDiveKey("MSFT"))
            ),
            decideDeepDiveStart(DeepDiveKey("MSFT"), isRunning = true, running = DeepDiveKey("AAPL"), top = Destination.DeepDiveRunning("MSFT"))
        )
    }

    @Test
    fun aRunningBuildWithNoKnownNameIsTreatedAsTheRequestedOne() {
        assertEquals(
            DeepDiveStartDecision.ShowRunning(DeepDiveKey("NVDA"), alreadyShowing = true, replaceTop = false, message = null),
            decideDeepDiveStart(DeepDiveKey.of("nvda", null), isRunning = true, running = null, top = Destination.DeepDiveRunning("NVDA"))
        )
    }

    @Test
    fun anotherPeriodOfTheSameCompanyWaitsToo() {
        val year = DeepDiveKey("AAPL", "2025-FY")
        val quarter = DeepDiveKey("AAPL", "2026-Q2")
        val shown = DeepDiveStartDecision.ShowRunning(
            year,
            alreadyShowing = false,
            replaceTop = true,
            message = "The AAPL 2025 Deep Dive is still being written. Start AAPL Q2 2026 when it is ready."
        )
        // From the picker, and from the failed entry of that quarter.
        for (top in listOf(Destination.DeepDivePick("AAPL"), Destination.DeepDiveRunning("AAPL", "2026-Q2"))) {
            assertEquals(shown, decideDeepDiveStart(quarter, isRunning = true, running = year, top = top))
        }
    }

    @Test
    fun theRunningPeriodPickedAgainShowsItWithoutAMessage() {
        val year = DeepDiveKey("AAPL", "2025-FY")
        assertEquals(
            DeepDiveStartDecision.ShowRunning(year, alreadyShowing = false, replaceTop = true, message = null),
            decideDeepDiveStart(year, isRunning = true, running = year, top = Destination.DeepDivePick("AAPL"))
        )
        assertEquals(
            DeepDiveStartDecision.ShowRunning(year, alreadyShowing = true, replaceTop = false, message = null),
            decideDeepDiveStart(year, isRunning = true, running = year, top = Destination.DeepDiveRunning("AAPL", "2025-FY"))
        )
    }
}
