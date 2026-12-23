package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import java.io.File
import javax.imageio.ImageIO
import org.junit.Rule
import org.junit.Test

/** The pages of the one-minute story; it looks the same in both themes. Run: render.sh '^story-' */
class TodayStoryRenders {

    private val dark = listOf(PreviewTheme.DARK)

    @get:Rule
    val rule = createComposeRule()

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

    /** Long names, four companies in one week, and one that has news but no sales by quarter. */
    @Test
    fun longNames() {
        val names = listOf("Philip Morris International", "Berkshire Hathaway", "Mitsubishi UFJ Financial Group", "Taiwan Semiconductor")
        val base = TodayPageFixtures.view
        val view = base.copy(
            companies = base.companies.zip(names) { c, name -> c.copy(name = name, sales = if (c.news.isEmpty()) c.sales else null) },
            events = base.events.map { e -> e.copy(tag = base.companies.indexOfFirst { it.ticker == e.ticker }.takeIf { it >= 0 }?.let(names::get) ?: e.tag) },
        )
        pages("long", view, 4)
        repeat(4) { i ->
            renderScreen("story-long-360-${i + 1}", widthDp = 360, heightDp = 780, fontScale = 1.3f, glow = false, themes = dark, settleMs = 1700) {
                TodayStoryPreview(view, startAt = i)
            }
        }
    }

    /** A finger holds the story halfway between two pages, and pulls it down. */
    @Test
    fun held() {
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Dark) { Box(Modifier.size(412.dp, 915.dp).testTag("story")) { TodayStoryPreview(TodayPageFixtures.quiet) } }
        }
        rule.waitForIdle()
        rule.onNodeWithTag("story").performTouchInput {
            down(Offset(width * 0.8f, height * 0.5f))
            repeat(10) { moveBy(Offset(-width * 0.052f, 0f)) }
        }
        capture("story-swipe-50")
        rule.onNodeWithTag("story").performTouchInput { up() }
        rule.waitForIdle()
        rule.onNodeWithTag("story").performTouchInput {
            down(Offset(width * 0.5f, height * 0.3f))
            repeat(10) { moveBy(Offset(0f, 12f * density)) }
        }
        capture("story-pull")
    }

    private fun capture(name: String) {
        rule.waitForIdle()
        ImageIO.write(rule.onNodeWithTag("story").captureToImage().toAwtImage(), "png", File(screensOutDir, "$name-dark.png"))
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
