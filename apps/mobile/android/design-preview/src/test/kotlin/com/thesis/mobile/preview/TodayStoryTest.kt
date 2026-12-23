package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.screens.TodayStoryScreen
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** The one-minute story under the finger, with its buttons, with large text and for a screen reader. */
class TodayStoryTest {

    @get:Rule
    val rule = createComposeRule()

    private val headlines = listOf("NVIDIA has news.", "JPMorgan is next.", "Fed meeting notes.", "Your busiest days are 27 and 28 January.", "You are up to date.")
    private val questions = with(TodayStoryCopy) { listOf(TO_COMPANIES, TO_DATE, TO_AHEAD, TO_DONE, BACK_TO_TODAY) }
    private val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    private var closed = 0

    private fun set(width: Int = 412, height: Int = 915, fontScale: Float = 1f, reduced: Boolean = false, content: @Composable () -> Unit = { TodayStoryPreview(onClose = { closed++ }) }) {
        rule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
                ThesisTheme(mode = ThemeMode.Dark) {
                    CompositionLocalProvider(LocalReducedMotion provides reduced) {
                        Box(Modifier.size(width.dp, height.dp).testTag("story")) { content() }
                    }
                }
            }
        }
    }

    private fun touch(block: TouchInjectionScope.() -> Unit) {
        rule.onNodeWithTag("story").performTouchInput(block)
        rule.waitForIdle()
    }

    /** Page [i] is in view, and it is the only one a screen reader finds. */
    private fun assertOn(i: Int) {
        rule.waitForIdle()
        rule.onAllNodes(heading).assertCountEquals(1)
        rule.onNodeWithText(headlines[i]).assertIsHeading()
    }

    @Test
    fun theButtonsLeadThroughEveryPageAndOut() {
        set()
        headlines.indices.forEach { i ->
            assertOn(i)
            if (i > 0) rule.onNodeWithText(headlines[i]).assertIsFocused()
            rule.onNodeWithText(questions[i]).assertRole(Role.Button).performClick()
        }
        assertEquals(1, closed)
        rule.onNodeWithText(TodayStoryCopy.BACK).performClick()
        assertOn(3)
        rule.onNodeWithText(headlines[3]).assertIsFocused()
        rule.onNodeWithContentDescription(TodayPageCopy.CLOSE).performClick()
        assertEquals(2, closed)
    }

    @Test
    fun aSwipeMovesOnePageHoweverFastItIs() {
        set()
        touch { swipeLeft(durationMillis = 40) }
        assertOn(1)
        touch { swipeLeft(durationMillis = 600) }
        assertOn(2)
        touch { swipeRight(durationMillis = 40) }
        assertOn(1)
        // Held a little and let go: it goes back.
        touch {
            down(center)
            repeat(8) { moveBy(Offset(-width * 0.03f, 0f), delayMillis = 60) }
            advanceEventTime(400)
            up()
        }
        assertOn(1)
    }

    @Test
    fun theRightPartOfThePageGoesOnAndTheLeftGoesBack() {
        set()
        touch { click(Offset(width * 0.9f, height * 0.4f)) }
        assertOn(1)
        touch { click(Offset(width * 0.4f, height * 0.4f)) }
        assertOn(2)
        touch { click(Offset(width * 0.2f, height * 0.4f)) }
        assertOn(1)
        // A thumb that rests on the page while you read does not turn it.
        touch {
            down(Offset(width * 0.9f, height * 0.4f))
            advanceEventTime(900)
            up()
        }
        assertOn(1)
    }

    @Test
    fun twoQuickTapsGoTwoPagesOn() {
        set()
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText(questions[0]).performClick()
        rule.mainClock.advanceTimeBy(64)
        rule.onNodeWithTag("story").performTouchInput { click(Offset(width * 0.9f, height * 0.4f)) }
        rule.mainClock.autoAdvance = true
        assertOn(2)
    }

    @Test
    fun aFingerCatchesAPageOnItsWay() {
        set()
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText(questions[0]).performClick()
        rule.mainClock.advanceTimeBy(112)
        rule.onNodeWithTag("story").performTouchInput {
            down(center)
            repeat(6) { moveBy(Offset(width * 0.08f, 0f)) }
            up()
        }
        rule.mainClock.autoAdvance = true
        assertOn(0)
    }

    private fun pullDown(dp: Int) = touch {
        down(Offset(width / 2f, height * 0.3f))
        repeat(10) { moveBy(Offset(0f, dp * density / 10f), delayMillis = 40) }
        advanceEventTime(300)
        up()
    }

    @Test
    fun pullingItDownFarEnoughClosesIt() {
        set()
        fun place() = rule.onNodeWithText(questions[0]).fetchSemanticsNode().boundsInRoot
        val atRest = place()
        pullDown(80)
        assertEquals(0, closed)
        assertOn(0)
        assertEquals(atRest, place())
        pullDown(200)
        assertEquals(1, closed)
    }

    @Test
    fun theStoryFollowsThePullingFingerBothWays() {
        set()
        fun top() = rule.onNodeWithText(headlines[0]).fetchSemanticsNode().positionInRoot.y
        val atRest = top()
        touch {
            down(Offset(width / 2f, height * 0.3f))
            repeat(10) { moveBy(Offset(0f, 9 * density)) }
        }
        val pulled = top()
        assertTrue("$pulled", pulled > atRest + 30)
        touch { repeat(5) { moveBy(Offset(0f, -9 * density)) } }
        assertTrue("${top()}", top() < pulled - 15)
        touch { up() }
        assertEquals(atRest, top(), 0.5f)
        assertEquals(0, closed)
    }

    @Test
    fun theDateCanBeRemembered() {
        val set = mutableListOf<String>()
        set {
            var reminders by remember { mutableStateOf(emptySet<String>()) }
            TodayStoryPreview(startAt = 2, reminders = reminders, onSetReminder = { r, on ->
                set += "${r.id} $on"
                reminders = if (on) reminders + r.id else reminders - r.id
            })
        }
        rule.onNodeWithText(TodayPageCopy.REMIND).assertIsOff().performClick()
        assertOn(2)
        rule.onNodeWithText(TodayPageCopy.REMINDED).assertIsOn()
        assertEquals(listOf("fed-notes:2026-12-30 true"), set)
        rule.onNodeWithText(questions[2]).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(questions[3]).performClick()
        rule.waitForIdle()
        rule.onNodeWithText("We will remind you of 1 date.", substring = true).assertExists()
    }

    @Test
    fun aScreenReaderHearsThePlaceAndWhatTheDrawingsSay() {
        set()
        fun title(text: String) = rule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, text)).assertExists()
        title("Card 1 of 5, Wednesday 23 December")
        rule.onNodeWithText(questions[0]).performClick()
        rule.waitForIdle()
        title("Card 2 of 5, Your companies")
        rule.onNodeWithContentDescription("Card 2 of 5, Your companies").assertExists()
        rule.onNodeWithContentDescription("JPMorgan in 22 days, Microsoft in about 35 days, Apple in about 36 days, NVIDIA around 24 February").assertExists()
        rule.onNodeWithText(questions[1]).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(questions[2]).performClick()
        rule.waitForIdle()
        rule.onNodeWithContentDescription("Wednesday 27 January: Fed decides on interest rates, Microsoft results. Thursday 28 January: US growth, prices and spending, Apple results").assertExists()
        rule.onAllNodes(SemanticsMatcher("a question") { n -> n.config.getOrElse(SemanticsProperties.Text) { emptyList() }.any { it.text in questions } }).assertCountEquals(1)
    }

    private fun assertFits(width: Int, height: Int, fontScale: Float) {
        set(width, height, fontScale)
        val story = rule.onNodeWithTag("story").getUnclippedBoundsInRoot()
        headlines.indices.forEach { i ->
            assertOn(i)
            rule.assertAllTouchTargetsAtLeast()
            // The headline starts below the dashes, and every page can be read to its end above the buttons.
            val next = rule.onNodeWithText(questions[i]).assertIsDisplayed()
            assertTrue("the button of page ${i + 1} is outside", next.getUnclippedBoundsInRoot().bottom <= story.bottom)
            rule.onNodeWithText(headlines[i]).performScrollTo().assertIsDisplayed()
            if (i == 2) rule.onNodeWithText(TodayPageCopy.REMIND).performScrollTo().assertIsDisplayed()
            next.performClick()
        }
        assertEquals(1, closed)
    }

    @Test fun itFitsAPhone() = assertFits(412, 915, 1f)
    @Test fun itFitsASmallPhoneWithLargeText() = assertFits(360, 780, 2f)
    @Test fun itFitsALowWindow() = assertFits(412, 360, 1f)
    @Test fun itFitsAPhoneOnItsSide() = assertFits(800, 360, 1.3f)

    @Test
    fun withReducedMotionEverythingStillWorks() {
        set(reduced = true)
        rule.onNodeWithText(questions[0]).performClick()
        assertOn(1)
        rule.onNodeWithText(headlines[1]).assertIsFocused()
        touch { swipeLeft(durationMillis = 100) }
        assertOn(2)
        touch { swipeRight(durationMillis = 100) }
        assertOn(1)
        pullDown(200)
        assertEquals(1, closed)
    }

    @Test
    fun theStoryStaysWhereItIsWhenAPageGoes() {
        var view by mutableStateOf(TodayPageFixtures.view)
        set { TodayStoryPreview(view, startAt = 4) }
        assertOn(4)
        // The companies are gone after a refresh: one page less.
        view = TodayPageFixtures.noCompanies
        rule.waitForIdle()
        rule.onNodeWithText(headlines[4]).assertIsHeading()
        rule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, "Card 4 of 4, Done")).assertExists()
    }

    @Test
    fun withoutAnAnswerItSaysSoAndLeadsBack() {
        var failed by mutableStateOf(false)
        var asked = 0
        set { TodayPageLocals { TodayStoryScreen(null, failed, emptySet(), PaddingValues(), { asked++ }, { _, _ -> }, { closed++ }) } }
        rule.onNodeWithText(TodayPageCopy.LOADING).assertExists()
        assertEquals(1, asked)
        failed = true
        rule.waitForIdle()
        rule.onNodeWithText(TodayPageCopy.LOAD_FAILED, substring = true).assertExists()
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(TodayStoryCopy.BACK_TO_TODAY).performClick()
        assertEquals(1, closed)
    }
}
