package com.thesis.mobile.preview

import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import org.junit.Test

/** The pages of the one-minute story; it looks the same in both themes. Run: render.sh '^story-' */
class TodayStoryRenders {

    private val dark = listOf(PreviewTheme.DARK)

    @Test fun news() { pages("view", TodayPageFixtures.view, 5) }
    @Test fun quiet() { pages("quiet", TodayPageFixtures.quiet, 1) }
    @Test fun noCompanies() { pages("no-companies", TodayPageFixtures.noCompanies, 4) }
    @Test fun oneCompany() { pages("one", TodayPageFixtures.oneCompany, 5) }
    @Test fun many() { pages("many", TodayPageFixtures.many, 5) }
    @Test fun gaps() { pages("gaps", TodayPageFixtures.gaps, 5) }

    @Test
    fun results() {
        repeat(5) { i ->
            renderScreen("story-results-${i + 1}", glow = false, themes = dark, settleMs = 1700) {
                TodayStoryPreview(TodayPageFixtures.results, startAt = i, memory = TodayPageFixtures.resultsMemory, clock = TodayPageFixtures.resultsClock)
            }
        }
    }

    /** Each drawing on its way: 200, 600 and 1300 ms after its page came into view (it waits 140 ms first). */
    @Test
    fun drawing() {
        for (ms in listOf(200L, 600L, 1300L)) repeat(5) { i ->
            renderScreen("story-draw-${i + 1}-$ms", glow = false, themes = dark, settleMs = ms, frameMs = 20) {
                TodayStoryPreview(TodayPageFixtures.quiet, startAt = i)
            }
        }
    }

    @Test fun narrow() { sizes("360-1_3x", 360, 780, 1.3f) }
    @Test fun narrowLarge() { sizes("360-2_0x", 360, 780, 2f) }
    @Test fun low() { sizes("412x360", 412, 360, 1f) }
    @Test fun landscape() { sizes("800x360", 800, 360, 1f) }

    @Test
    fun reducedMotion() {
        repeat(5) { i ->
            renderScreen("story-calm-${i + 1}", glow = false, themes = dark, settleMs = 0, reducedMotion = true) {
                TodayStoryPreview(TodayPageFixtures.quiet, startAt = i)
            }
        }
    }

    private fun pages(name: String, view: TodayView, count: Int) = repeat(count) { i ->
        renderScreen("story-$name-${i + 1}", glow = false, themes = dark, settleMs = 1700) { TodayStoryPreview(view, startAt = i) }
    }

    private fun sizes(name: String, width: Int, height: Int, fontScale: Float) = repeat(5) { i ->
        renderScreen("story-$name-${i + 1}", widthDp = width, heightDp = height, fontScale = fontScale, glow = false, themes = dark, settleMs = 1700) {
            TodayStoryPreview(startAt = i, reminders = setOf("fed-notes:2026-12-30"))
        }
    }
}
