package com.thesis.mobile.ui.screens

import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep
import org.junit.Assert.assertEquals
import org.junit.Test

class WarningLightsTest {
    private fun preview(failed: Int, unknown: Int = 0) =
        OfferPreview("MSFT", "Microsoft", failed, unknown, "USD", null, null, null, null)

    @Test
    fun everyCountIsDrawnAsItIs() {
        for (failed in 0..OfferPreview.TESTS) for (unknown in 0..OfferPreview.TESTS - failed) {
            val lights = lightsOf(failed, unknown)
            assertEquals(OfferPreview.TESTS, lights.size)
            assertEquals(failed, lights.count { it == Light.Failed })
            assertEquals(unknown, lights.count { it == Light.Unknown })
        }
    }

    @Test
    fun theHeadlineSaysTheCount() {
        fun says(preview: OfferPreview?) = DeepDiveOfferCopy.headline(OfferStep.ForSale, preview).says
        assertEquals("Four warning lights.", says(null))
        assertEquals("None of the four warning lights is on.", says(preview(0)))
        assertEquals("One of four warning lights is on.", says(preview(1)))
        assertEquals("Two of four warning lights are on.", says(preview(2, 1)))
        assertEquals("All four warning lights are on.", says(preview(4)))
        assertEquals("Microsoft,", says(preview(0, 4)))
    }

    @Test
    fun aPaymentThatWaitsIsWhatTheHeadlineIsAbout() {
        for (step in listOf(OfferStep.Confirming, OfferStep.Pending, OfferStep.Unconfirmed)) {
            assertEquals(DeepDiveOfferCopy.headline(step, null), DeepDiveOfferCopy.headline(step, preview(1)))
        }
    }
}
