package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.runtime.saveable.SaveableStateRegistry
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.todayPage
import com.thesis.mobile.ui.copy.TodayLandCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.platform.HapticKind
import com.thesis.mobile.ui.platform.PreviewHaptics
import com.thesis.mobile.ui.screens.OpenDate
import com.thesis.mobile.ui.screens.TodayLandState
import com.thesis.mobile.ui.screens.TodayLandscape
import com.thesis.mobile.ui.screens.rememberTodayLandState
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test

/** The landscape of dates under a finger, with buttons and keys, and as a screen reader meets it. */
@OptIn(ExperimentalTestApi::class)
class TodayLandTest {

    @get:Rule
    val rule = createComposeRule()

    private var view by mutableStateOf(TodayPageFixtures.view)
    private var clock by mutableStateOf(TodayPageFixtures.clock)
    private var opened: OpenDate? = null
    private var taken = false
    private lateinit var state: TodayLandState
    private lateinit var list: LazyListState

    private val today = "Wednesday 23 December: US prices and spending"
    private val tomorrow = "Thursday 24 December: US market closes early"
    private val christmas = "Friday 25 December: US market closed"
    private val jpmorgan = "Thursday 14 January: JPMorgan results, US producer prices"
    private val lastDay = "Friday 5 February: US jobs report"

    @Before fun quietHaptics() = PreviewHaptics.clear()

    @Composable
    private fun Page(widthDp: Int, fontScale: Float, reduced: Boolean) {
        CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
            ThesisTheme(mode = ThemeMode.Dark, reduceMotion = reduced) {
                TodayPageLocals(clock) {
                    val page = remember(view, clock) { todayPage(view, clock = clock) }
                    var reminders by remember { mutableStateOf(emptySet<String>()) }
                    state = rememberTodayLandState()
                    list = rememberLazyListState()
                    LazyColumn(Modifier.size(widthDp.dp, 700.dp).pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { if (taken) it.consume() }
                        }
                    }, list) {
                        item {
                            Box(Modifier.testTag("block")) {
                                TodayLandscape(page, state, reminders, { r, on -> reminders = if (on) reminders + r.id else reminders - r.id }, { opened = it })
                            }
                        }
                        item { Box(Modifier.fillMaxSize().height(1500.dp)) }
                    }
                }
            }
        }
    }

    private fun show(widthDp: Int = 412, fontScale: Float = 1f, reduced: Boolean = false) =
        rule.setContent { Page(widthDp, fontScale, reduced) }

    private val land get() = rule.onNodeWithContentDescription(TodayLandCopy.LAND)
    private val next get() = rule.onNodeWithContentDescription(TodayLandCopy.NEXT)
    private val previous get() = rule.onNodeWithContentDescription(TodayLandCopy.PREVIOUS)

    private fun assertDay(spoken: String) {
        rule.waitForIdle()
        assertEquals(spoken, land.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
    }

    /** One by one, as on a phone: the preview draws once for each step of its clock. */
    private fun frames(count: Int) = repeat(count) { rule.mainClock.advanceTimeByFrame() }

    private fun drag(dx: Float, steps: Int = 40, hold: Boolean = true, up: TouchInjectionScope.() -> Unit = { up() }) = land.performTouchInput {
        down(center)
        repeat(steps) { moveBy(Offset(dx / steps, 0f)) }
        // A finger that rests before it leaves does not throw.
        if (hold) advanceEventTime(300)
        up()
    }

    // ---- Finger

    @Test
    fun theLandFollowsAFingerOneToOneAndSettlesOnADate() {
        show()
        land.performTouchInput {
            down(center)
            moveBy(Offset(-viewConfiguration.touchSlop - 1f, 0f))
            moveBy(Offset(-53f, 0f))
        }
        rule.waitForIdle()
        assertEquals(2f, state.at, 0.02f)
        land.performTouchInput { moveBy(Offset(-27f, 0f)); advanceEventTime(300); up() }
        assertDay(christmas)
        assertEquals(2f, state.at, 0f)
        rule.onNodeWithText("In 2 days, Friday 25 December").assertExists()
        // Back to today in small steps: a tick for each date that comes under the bead.
        PreviewHaptics.clear()
        drag(27f * 2 + 18f)
        assertDay(today)
        assertEquals(listOf(HapticKind.Tick, HapticKind.Tick), PreviewHaptics.log)
    }

    @Test
    fun aThrowCarriesTheLandAndTheEndsGiveWayOnlyALittle() {
        show()
        drag(-200f, steps = 6, hold = false)
        rule.waitForIdle()
        assertTrue("thrown to ${state.at}", state.at >= 7f)
        rule.runOnIdle { state.travelTo(LocalDate.of(2026, 12, 23)) }
        assertDay(today)
        land.performTouchInput { down(center); moveBy(Offset(viewConfiguration.touchSlop + 1f, 0f)); moveBy(Offset(100f, 0f)) }
        rule.waitForIdle()
        assertTrue("pulled to ${state.at}", state.at < -0.9f && state.at > -1.3f)
        land.performTouchInput { up() }
        assertDay(today)
        assertEquals(0f, state.at, 0f)
    }

    @Test
    fun aFingerThatTheSystemTakesAwayLeavesTheLandOnTheNearestDate() {
        show()
        land.performTouchInput { down(center); repeat(8) { moveBy(Offset(-20f, 0f)) } }
        rule.waitForIdle()
        assertEquals(142f / 27f, state.at, 0.02f)
        // The way back from the edge of the screen reaches the land as a finger that lifts and is already used.
        taken = true
        land.performTouchInput { up() }
        assertDay("Wednesday 30 December: Fed meeting notes")
        assertEquals(7f, state.at, 0f)
    }

    @Test
    fun aFingerThatMovesUpScrollsThePage() {
        show()
        land.performTouchInput { down(center); repeat(10) { moveBy(Offset(-3f, -20f)) }; advanceEventTime(300); up() }
        rule.waitForIdle()
        assertTrue("scrolled ${list.firstVisibleItemScrollOffset}", list.firstVisibleItemScrollOffset > 100)
        assertEquals(0f, state.at, 0f)
    }

    @Test
    fun aTapGoesToTheNearestDateAndCatchesALandThatMoves() {
        show()
        // Fed notes on the 30th: seven days to the right of the bead.
        land.performTouchInput { down(Offset(width * 0.36f + 7 * 27f + 8f, centerY)); up() }
        assertDay("Wednesday 30 December: Fed meeting notes")
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { state.travelTo(LocalDate.of(2027, 2, 5)) }
        frames(15)
        land.performTouchInput { down(center) }
        val caught = state.at
        frames(25)
        assertEquals(caught, state.at, 0f)
        assertTrue("caught at $caught", caught > 8f && caught < 43f)
        land.performTouchInput { up() }
        rule.mainClock.autoAdvance = true
        rule.waitForIdle()
        assertEquals(state.goal.toFloat(), state.at, 0f)
        assertTrue(abs(state.at - caught) < 8f)
    }

    private fun abs(v: Float) = kotlin.math.abs(v)

    // ---- Buttons, keys, screen reader

    @Test
    fun theButtonsStepFromDateToDateAndEndAtTheEnds() {
        show()
        previous.assertIsNotEnabled()
        next.assertIsEnabled().performClick()
        assertDay(tomorrow)
        rule.onNodeWithText("Tomorrow, 20:00").assertExists()
        // Two quick taps go two dates further, also while the land still moves.
        rule.mainClock.autoAdvance = false
        next.performClick()
        rule.mainClock.advanceTimeByFrame()
        next.performClick()
        rule.mainClock.autoAdvance = true
        assertDay("Wednesday 30 December: Fed meeting notes")
        rule.runOnIdle { state.travelTo(LocalDate.of(2027, 2, 5)) }
        assertDay(lastDay)
        next.assertIsNotEnabled()
        previous.assertIsEnabled()
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun aScreenReaderMovesItAsOneThing() {
        show()
        val node = land.fetchSemanticsNode()
        val range = node.config[SemanticsProperties.ProgressBarRangeInfo]
        assertEquals(0f, range.current, 0f)
        assertEquals(range.range.endInclusive.toInt() - 1, range.steps)
        val actions = node.config[SemanticsActions.CustomActions]
        assertEquals(listOf(TodayLandCopy.NEXT, TodayLandCopy.PREVIOUS), actions.map { it.label })
        rule.runOnIdle { actions[0].action() }
        assertDay(tomorrow)
        rule.runOnIdle { land.fetchSemanticsNode().config[SemanticsActions.CustomActions][1].action() }
        assertDay(today)
        land.performSemanticsAction(SemanticsActions.SetProgress) { it(2f) }
        assertDay(christmas)
        land.performSemanticsAction(SemanticsActions.SetProgress) { it(1.6f) }
        assertDay(tomorrow)
        rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)).assertDoesNotExist()
        rule.onNode(hasSetTextAction()).assertDoesNotExist()
    }

    @Test
    fun theArrowKeysMoveIt() {
        show()
        land.requestFocus()
        land.performKeyInput { pressKey(Key.DirectionRight); pressKey(Key.DirectionRight) }
        assertDay(christmas)
        land.performKeyInput { pressKey(Key.DirectionLeft) }
        assertDay(tomorrow)
        land.performKeyInput { pressKey(Key.MoveEnd) }
        assertDay(lastDay)
        land.performKeyInput { pressKey(Key.MoveHome) }
        assertDay(today)
    }

    // ---- The text

    @Test
    fun theTextOffersTheOtherDateTheReminderAndTheRest() {
        show()
        rule.runOnIdle { state.travelTo(LocalDate.of(2027, 1, 14)) }
        assertDay(jpmorgan)
        rule.onNodeWithText("JPMorgan results").assertExists()
        rule.onNodeWithText(TodayPageCopy.REMIND).assertIsOff().performClick()
        rule.waitForIdle()
        rule.onNodeWithText(TodayPageCopy.REMINDED).assertIsOn()
        assertEquals(HapticKind.ToggleOn, PreviewHaptics.log.last())
        rule.onNodeWithText("Also: US producer prices").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("In 22 days, Thursday 14 January, 15:30").assertExists()
        rule.onNodeWithText("Also: JPMorgan results").assertExists()
        rule.onNodeWithText(TodayPageCopy.REMIND).assertIsOff()
        assertNull(opened)

        rule.runOnIdle { state.travelTo(LocalDate.of(2026, 12, 30)) }
        rule.waitForIdle()
        rule.onNodeWithText("Fed meeting notes", substring = true).performClick()
        assertEquals(OpenDate("fed-notes:2026-12-30", LocalDate.of(2026, 12, 30)), opened)
    }

    @Test
    fun theTextWaitsWhileTheLandFlies() {
        show()
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { state.travelTo(LocalDate.of(2027, 2, 5)) }
        frames(20)
        assertTrue(state.flying)
        assertEquals(0, state.told)
        rule.onNodeWithText("US prices and spending", substring = true).assertExists()
        rule.mainClock.autoAdvance = true
        rule.waitForIdle()
        assertEquals(44, state.told)
        rule.onNodeWithText("US jobs report", substring = true).assertExists()
    }

    @Test
    fun theBlockKeepsItsHeightFromDayToDay() = heights(412)

    @Test
    fun theBlockKeepsItsHeightOnASmallPhone() = heights(360)

    private fun heights(widthDp: Int) {
        show(widthDp, reduced = true)
        val seen = mutableMapOf<String, Float>()
        do {
            rule.waitForIdle()
            seen[land.fetchSemanticsNode().config[SemanticsProperties.StateDescription]] = rule.onNodeWithTag("block").getUnclippedBoundsInRoot().height.value
            val before = state.goal
            rule.runOnIdle { land.fetchSemanticsNode().config[SemanticsActions.CustomActions][0].action() }
            rule.waitForIdle()
        } while (state.goal != before)
        assertTrue(seen.size > 12)
        assertEquals(seen.toString(), 1, seen.values.toSet().size)
    }

    @Test
    fun largeTextOnASmallPhoneIsNeverCut() {
        show(360, fontScale = 2f, reduced = true)
        listOf("2026-12-23", "2027-01-14", "2027-01-27", "2027-02-04").forEach { day ->
            rule.runOnIdle { state.travelTo(LocalDate.parse(day)) }
            rule.waitForIdle()
            rule.assertAllTouchTargetsAtLeast()
            val texts = rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true).fetchSemanticsNodes()
            assertTrue(texts.size >= 5)
            texts.forEach { node ->
                val layout = mutableListOf<TextLayoutResult>()
                node.config[SemanticsActions.GetTextLayoutResult].action!!(layout)
                val text = layout.single()
                val cut = text.multiParagraph.didExceedMaxLines || text.didOverflowHeight ||
                    (0 until text.lineCount).any { text.getLineRight(it) > text.size.width + 1f || text.isLineEllipsized(it) }
                assertTrue("$day: ${text.layoutInput.text}", !cut)
            }
        }
    }

    // ---- Coming back, and new data

    @Test
    fun theDayStaysOverARotationAndStartsAgainOnANewDay() {
        var saved by mutableStateOf(SaveableStateRegistry(null) { true })
        var there by mutableStateOf(true)
        rule.setContent {
            CompositionLocalProvider(LocalSaveableStateRegistry provides saved) { if (there) Page(412, 1f, reduced = false) }
        }
        rule.waitForIdle()
        assertEquals(1f, state.rise, 0f)
        rule.runOnIdle { state.travelTo(LocalDate.of(2027, 1, 14)) }
        assertDay(jpmorgan)
        val before = state
        val kept = rule.runOnIdle { saved.performSave().also { there = false } }
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { saved = SaveableStateRegistry(kept) { true }; there = true }
        rule.mainClock.advanceTimeByFrame()
        assertTrue(state !== before)
        // The ranges are there at once: they come up only the first time.
        assertEquals(1f, state.rise, 0f)
        assertEquals(22f, state.at, 0f)
        rule.mainClock.autoAdvance = true
        assertDay(jpmorgan)
        rule.runOnIdle { clock = Clock.offset(clock, Duration.ofDays(1)) }
        assertDay(tomorrow)
        assertEquals(0f, state.at, 0f)
    }

    @Test
    fun aDayWithoutDatesInNewDataHandsOverToTheNearest() {
        show()
        rule.runOnIdle { state.travelTo(LocalDate.of(2027, 1, 28)) }
        rule.waitForIdle()
        assertEquals(36, state.goal)
        rule.runOnIdle { view = view.without("results:AAPL", "gdp:2027-01-28") }
        rule.waitForIdle()
        assertEquals(35f, state.at, 0f)
        rule.onNodeWithText("Microsoft results").assertExists()
    }

    private fun TodayView.without(vararg ids: String) = copy(events = events.filter { it.id !in ids })

    @Test
    fun theBeadCanBeFoundOnScreen() {
        show()
        rule.waitForIdle()
        val at = rule.runOnIdle { state.beadInRoot()!! }
        assertEquals(412 * 0.36f, at.x, 0.5f)
        assertTrue("bead at $at", at.y > 60f && at.y < 250f)
        rule.runOnIdle { list.dispatchRawDelta(50f) }
        rule.waitForIdle()
        assertEquals(at.y - 50f, rule.runOnIdle { state.beadInRoot()!!.y }, 0.5f)
    }

    // ---- Reduced motion

    @Test
    fun withReducedMotionEverythingIsThereAtOnce() {
        rule.mainClock.autoAdvance = false
        show(reduced = true)
        rule.mainClock.advanceTimeByFrame()
        assertEquals(1f, state.rise, 0f)
        rule.runOnUiThread { state.travelTo(LocalDate.of(2027, 2, 5)) }
        frames(4)
        assertEquals(44f, state.at, 0f)
        assertEquals(44, state.told)
        assertTrue(!state.flying)
        rule.mainClock.autoAdvance = true
        assertDay(lastDay)
        drag(27f * 8 + 18f)
        assertDay("Thursday 28 January: Apple results, US growth, prices and spending")
    }
}
