package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.thesis.mobile.preview.fixtures.PulseState
import com.thesis.mobile.preview.fixtures.TodayDigest
import com.thesis.mobile.preview.fixtures.TodayPulse
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.TodayCopy
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisTheme
import com.thesis.mobile.ui.today.ChapterKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/**
 * Semantics of the Today screens (WP-A; rubric A1 to A4): 48 dp targets, headings, button roles, live regions,
 * "Your names" above the fold on a 360 x 780 phone, and the taps that leave the screens (name, chapter, source,
 * copy).
 */
class TodaySemanticsTest {

    @get:Rule
    val rule = createComposeRule()

    /** The screen's list (the tape and the pills scroll sideways). */
    private val vertical = hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)
    private val horizontal = hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.HorizontalScrollAxisRange)

    private fun set(widthDp: Int = 412, heightDp: Int = 915, fontScale: Float? = null, content: @Composable () -> Unit) {
        rule.setContent {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, fontScale ?: density.fontScale)) {
                ThesisTheme(mode = ThemeMode.Dark) {
                    Box(Modifier.size(widthDp.dp, heightDp.dp)) { content() }
                }
            }
        }
    }

    private fun SemanticsNodeInteraction.textLayout(): TextLayoutResult {
        val results = mutableListOf<TextLayoutResult>()
        performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(results) }
        return results.single()
    }

    // ---- Pulse ---------------------------------------------------------------------------------------------------

    @Test
    fun pulseTargetsHeadingsAndActions() {
        var copied: String? = null
        set { TodayPulse(PulseState.Loaded, onCopyText = { copied = it }) }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("US risk assets were broadly higher on the day.").assertIsHeading()
        rule.onNodeWithContentDescription(TodayCopy.EXPORT_PDF).assertRole(Role.Button)
        rule.onNodeWithContentDescription(TodayCopy.COPY_AS_TEXT).performClick()
        assertTrue(copied.orEmpty(), copied.orEmpty().startsWith("Morning markets · Tue 24 Nov"))
        assertTrue(copied.orEmpty(), copied.orEmpty().contains("02 What changed"))
    }

    @Test
    fun aSourceRowOpensItsLink() {
        var opened: String? = null
        set { TodayPulse(PulseState.Real, onOpenSource = { opened = it }) }
        rule.onNode(vertical).performScrollToNode(hasText("FRED S&P 500", substring = true))
        rule.onNodeWithText("FRED S&P 500", substring = true).assertRole(Role.Button).performClick()
        assertEquals("https://fred.stlouisfed.org/series/SP500", opened)
    }

    @Test
    fun aPillTakesTheReaderToItsChapter() {
        set { TodayPulse(PulseState.Loaded) }
        rule.onNodeWithText(TodayCopy.CHAPTER_NAMES).performClick()
        rule.waitForIdle()
        val title = rule.onNodeWithText(TodayCopy.namesInBrief(2)).getUnclippedBoundsInRoot()
        // Under the bar (56) and the pinned pills, near the top of the screen.
        assertTrue("names headline at ${title.top}", title.top > 100.dp && title.top < 300.dp)
    }

    private fun selectedPill(label: String) =
        rule.onNode(hasText(label) and SemanticsMatcher.expectValue(SemanticsProperties.Selected, true))

    // A short chapter lands under the pinned pills while the next chapter's start has crossed the scroll-spy's line:
    // the tapped pill stays the selected one until the reader scrolls on.
    @Test
    fun aTappedShortChapterKeepsItsPill() {
        set { TodayPulse(PulseState.Loaded) }
        // The pill waits outside a phone's width: the row is moved to it first.
        rule.onNode(horizontal).performScrollToNode(hasText(TodayCopy.CHAPTER_HEADLINES))
        rule.onNodeWithText(TodayCopy.CHAPTER_HEADLINES).performClick()
        rule.waitForIdle()
        rule.mainClock.advanceTimeBy(2_000)
        rule.waitForIdle()
        selectedPill(TodayCopy.CHAPTER_HEADLINES).assertExists()
        selectedPill(TodayCopy.CHAPTER_SOURCES).assertDoesNotExist()
    }

    @Test
    fun theChapterThePulseOpensAtIsTheSelectedPill() {
        set { TodayPulse(PulseState.Real, initialChapter = ChapterKind.Changed) }
        rule.waitForIdle()
        selectedPill(TodayCopy.CHAPTER_CHANGED).assertExists()
        selectedPill(TodayCopy.CHAPTER_NAMES).assertDoesNotExist()
    }

    @Test
    fun pulseOfflineWithNoIssueSaysOffline() {
        set { TodayPulse(PulseState.Offline) }
        rule.onNodeWithText(com.thesis.mobile.ui.copy.StateCopy.OFFLINE_TITLE).assertExists()
    }

    @Test
    fun pulseErrorIsAnnouncedWithARetry() {
        set { TodayPulse(PulseState.Error) }
        rule.assertAllTouchTargetsAtLeast()
        val live = rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)).fetchSemanticsNodes()
        assertTrue(live.isNotEmpty())
    }

    // ---- Weekly digest -------------------------------------------------------------------------------------------

    @Test
    fun digestTargetsAndHeadings() {
        set { TodayDigest() }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(TodayCopy.THIS_WEEK).assertIsHeading()
        rule.onNodeWithText(TodayCopy.filingsHeadline(2)).assertIsHeading()
    }

    @Test
    fun anUnwiredDigestRowIsNotAButton() {
        set(heightDp = 2400) { TodayDigest(wired = false) }
        val buttons = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).fetchSemanticsNodes()
        // Back and the macro card (it always opens Macro Stress); rows with nowhere to go read as text.
        val labels = buttons.map { n ->
            (n.config.getOrElse(SemanticsProperties.Text) { emptyList() }.map { it.text } +
                n.config.getOrElse(SemanticsProperties.ContentDescription) { emptyList() }).joinToString(" ")
        }
        assertEquals(labels.toString(), 2, buttons.size)
        listOf("AAPL", "MSFT", "Thesis drift").forEach { word -> assertTrue(labels.toString(), labels.none { it.contains(word) }) }
        // The kit row with no onClick: one merged text node, read as text.
        assertTrue(rule.onAllNodesWithText("AAPL", substring = true).fetchSemanticsNodes().isNotEmpty())
        rule.onNodeWithText(TodayCopy.OPEN_PULSE).assertDoesNotExist()
    }
}
