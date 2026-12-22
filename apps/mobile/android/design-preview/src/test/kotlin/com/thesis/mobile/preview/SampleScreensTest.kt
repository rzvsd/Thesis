package com.thesis.mobile.preview

import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Sample renders. Add one @Test (or one renderScreen call) per screen/state you want to review.
 * Run: gradle -p apps/mobile/android/design-preview test  (PNGs in design-preview/build/screens)
 */
class SampleScreensTest {

    @Test
    fun homeEmpty() {
        val pngs = renderScreen("home-empty") {
            TodayPagePreview(TodayPageFixtures.noCompanies)
        }
        pngs.forEach { assertTrue(it.length() > 0) }
    }
}
