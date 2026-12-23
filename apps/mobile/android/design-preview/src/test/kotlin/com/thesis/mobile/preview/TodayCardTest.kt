package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.todayPage
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.screens.CardEngraving
import com.thesis.mobile.ui.screens.CompanyCards
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CardState
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.TodayGuess
import com.thesis.mobile.ui.today.TodayMemory
import java.time.LocalDate
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** What the company cards do under a finger and for a screen reader, and the one time new sales are engraved. */
class TodayCardTest {

    @get:Rule
    val rule = createComposeRule()

    private val end = LocalDate.of(2026, 12, 31)
    private val quiet = cardsOf(TodayPageFixtures.quiet)
    private val gaps = cardsOf(TodayPageFixtures.gaps)
    private val results = cardsOf(TodayPageFixtures.results, TodayPageFixtures.resultsMemory, onResultsDay = true)
    private val seenResults = cardsOf(TodayPageFixtures.results, TodayPageFixtures.resultsMemory.salesSeen("MSFT", end, LocalDate.of(2027, 1, 27)), onResultsDay = true)

    // ---- What the page keeps, and what the cards told it
    private var cards by mutableStateOf(quiet)
    private var open by mutableStateOf<String?>(null)
    private var reminders by mutableStateOf(emptySet<String>())
    private val opened = mutableListOf<String>()
    private val guesses = mutableListOf<TodayGuess>()
    private val seen = mutableListOf<String>()
    private val links = mutableListOf<String>()
    private val list = LazyListState()

    private fun cardsOf(view: TodayView, memory: TodayMemory = TodayPageFixtures.memory, onResultsDay: Boolean = false) =
        todayPage(view, memory, if (onResultsDay) TodayPageFixtures.resultsClock else TodayPageFixtures.clock).cards()

    /** The cards in a list like the page's, [above] dp from its top. */
    private fun show(
        first: List<CompanyCard> = quiet, above: Int = 200, widthDp: Int = 412, fontScale: Float = 1f, reduced: Boolean = false,
        engraving: CardEngraving = CardEngraving(),
    ) {
        cards = first
        val browser = object : UriHandler {
            override fun openUri(uri: String) { links += uri }
        }
        rule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
                ThesisTheme(mode = ThemeMode.Dark) {
                    CompositionLocalProvider(LocalReducedMotion provides reduced, LocalUriHandler provides browser) {
                        TodayPageLocals {
                            Box(Modifier.size(widthDp.dp, WINDOW.dp)) {
                                LazyColumn(Modifier.fillMaxSize(), list) {
                                    item { Spacer(Modifier.height(above.dp)) }
                                    item {
                                        CompanyCards(
                                            cards, open, reminders,
                                            onToggle = { open = if (open == it) null else it },
                                            onOpenName = { opened += it },
                                            onSetReminder = { r, on -> reminders = if (on) reminders + r.id else reminders - r.id },
                                            onGuess = { guesses += it },
                                            onSalesSeen = { ticker, quarter -> seen += "$ticker $quarter" },
                                            modifier = Modifier.testTag(STACK),
                                            engraving = engraving,
                                        )
                                    }
                                    item { Spacer(Modifier.height(700.dp)) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun card(ticker: String) = cards.first { it.ticker == ticker }
    private fun head(ticker: String) = rule.onNode(hasClickAction() and hasContentDescription(card(ticker).spoken, substring = true))
    private fun openButton(ticker: String) = rule.onNodeWithText(TodayPageCopy.open(card(ticker).name))
    private fun stackHeight() = rule.onNodeWithTag(STACK).fetchSemanticsNode().size.height
    private fun withRole(role: Role) = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, role))
    /** Frame by frame: a longer step would hold back everything that waits for a state to change. */
    private fun pass(ms: Int) = repeat(ms / 16) {
        rule.mainClock.advanceTimeByFrame()
        rule.waitForIdle()
    }

    // ---- Opening

    @Test
    fun aTapOpensACardAndTheNextTapClosesIt() {
        show()
        val closed = stackHeight()
        openButton("MSFT").assertDoesNotExist()
        head("MSFT").assertRole(Role.Button).assert(hasStateDescription(TodayCardCopy.COLLAPSED)).performClick()
        head("MSFT").assert(hasStateDescription(TodayCardCopy.EXPANDED))
        openButton("MSFT").performClick()
        assertEquals(listOf("MSFT"), opened)
        head("MSFT").performClick()
        head("MSFT").assert(hasStateDescription(TodayCardCopy.COLLAPSED))
        openButton("MSFT").assertDoesNotExist()
        assertEquals(closed, stackHeight())
    }

    @Test
    fun onlyOneCardIsOpen() {
        show()
        head("MSFT").performClick()
        head("JPM").performClick()
        openButton("JPM").assertExists()
        openButton("MSFT").assertDoesNotExist()
        rule.onAllNodes(hasStateDescription(TodayCardCopy.EXPANDED)).fetchSemanticsNodes().let { assertEquals(1, it.size) }
    }

    @Test
    fun aCardCanBeTurnedBackHalfwayWithoutAJump() {
        show()
        val closed = stackHeight()
        rule.mainClock.autoAdvance = false
        fun frames(ms: Int) = List(ms / 16) {
            pass(16)
            stackHeight()
        }
        // Not by a tap: that takes some frames of its own.
        rule.runOnIdle { open = "MSFT" }
        val opening = frames(120)
        assertTrue("It should be on its way: $opening", opening.last() > closed + 40)
        rule.runOnIdle { open = null }
        val closing = frames(3000)
        fun List<Int>.steps() = zipWithNext { a, b -> abs(b - a) }
        // It slows down and turns; no frame moves it further than the opening did.
        assertTrue("$opening then $closing", (listOf(opening.last()) + closing).steps().max() <= opening.steps().max() * 1.5f)
        assertEquals(closed, closing.last())
        openButton("MSFT").assertDoesNotExist()
    }

    @Test
    fun withReducedMotionACardIsOpenAtOnce() {
        show(reduced = true)
        rule.mainClock.autoAdvance = false
        head("MSFT").performClick()
        pass(48)
        val open = stackHeight()
        pass(2000)
        assertEquals(open, stackHeight())
        openButton("MSFT").assertExists()
    }

    @Test
    fun anOpenedCardComesIntoView() {
        show(above = 480)
        head("AAPL").performClick()
        rule.waitForIdle()
        val foot = openButton("AAPL").fetchSemanticsNode().boundsInRoot
        assertTrue("Its buttons are at $foot", foot.bottom <= WINDOW && foot.height >= 48f)
        assertTrue(list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0)
    }

    @Test
    fun aCardThatFitsLeavesThePageAlone() {
        show(above = 100)
        head("JPM").performClick()
        rule.waitForIdle()
        assertEquals(0, list.firstVisibleItemIndex)
        assertEquals(0, list.firstVisibleItemScrollOffset)
    }

    @Test
    fun noNameRunsIntoTheCount() {
        val names = listOf("Philip Morris International", "Taiwan Semiconductor", "Berkshire Hathaway", "V")
        val all = names.mapIndexed { i, name -> quiet.first().copy(ticker = "T$i", name = name) } + seenResults.first { it.ticker == "MSFT" }.copy(name = "Thermo Fisher Scientific")
        var scale by mutableStateOf(1f)
        rule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f, scale)) {
                ThesisTheme(mode = ThemeMode.Dark) {
                    Box(Modifier.width(336.dp)) { CompanyCards(all, null, emptySet(), {}, {}, { _, _ -> }, {}, { _, _ -> }) }
                }
            }
        }
        for (size in listOf(1f, 1.3f, 1.6f, 2f)) {
            rule.runOnIdle { scale = size }
            for (card in all) {
                // In the unmerged tree the words that the button's own sentence replaces are still there.
                val name = rule.onNodeWithText(card.name, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
                val seal = rule.onAllNodesWithText(card.count!!, useUnmergedTree = true).fetchSemanticsNodes() + rule.onAllNodesWithText(card.countCaption!!, useUnmergedTree = true).fetchSemanticsNodes()
                val words = rule.onAllNodesWithText(card.line!!.label, useUnmergedTree = true).fetchSemanticsNodes()
                assertTrue("$size: ${card.name} at $name", seal.none { it.boundsInRoot.overlaps(name) })
                assertTrue("$size: a line under a count", seal.none { count -> words.any { it.boundsInRoot.overlaps(count.boundsInRoot) } })
            }
        }
    }

    private fun tops() = quiet.map { head(it.ticker).fetchSemanticsNode().positionInRoot.y }

    @Test
    fun cardsBelowTheWindowSlideIntoPlaceAndNoneBeforeThem() {
        rule.mainClock.autoAdvance = false
        show(above = 1_000)
        pass(64)
        // Two cards are in the window at once; the others are still under its edge.
        rule.runOnIdle { list.requestScrollToItem(0, 400) }
        rule.waitForIdle()
        val frames = List(70) { tops().also { pass(16) } }
        val rest = frames.last()
        assertTrue("$rest", rest[1] < WINDOW && rest[2] >= WINDOW)
        assertTrue("A card in sight moved", frames.all { it.take(2) == rest.take(2) })
        assertTrue("The lower ones should come from below", frames.any { it[3] > rest[3] + 20f })
        val step = TodayCardTokens.fanStep.value + 0.5f
        for (frame in frames) (1..3).forEach { i ->
            val more = frame[i] - frame[i - 1] - (rest[i] - rest[i - 1])
            assertTrue("A gap of $more over card $i", more <= step)
        }
        // Only once: coming back finds them in place.
        rule.runOnIdle { list.requestScrollToItem(0, 0) }
        pass(64)
        rule.runOnIdle { list.requestScrollToItem(0, 400) }
        rule.waitForIdle()
        repeat(10) {
            assertEquals(rest, tops())
            pass(16)
        }
    }

    // ---- For a screen reader

    @Test
    fun aClosedCardIsOneButtonThatSaysItAll() {
        show()
        withRole(Role.Button).fetchSemanticsNodes().let { nodes ->
            assertEquals(quiet.map { listOf(it.spoken) }, nodes.map { it.config[SemanticsProperties.ContentDescription] })
        }
        // The seal and its count are only for the eye: the button has said them.
        rule.onNodeWithText("22").assertDoesNotExist()
        rule.onNodeWithText(quiet.first().under, substring = true).assertDoesNotExist()
    }

    @Test
    fun cardsAreReadFromTopToBottom() {
        show()
        val groups = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.IsTraversalGroup, true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.TraversalIndex))
            .fetchSemanticsNodes().sortedBy { it.config[SemanticsProperties.TraversalIndex] }
        assertEquals(quiet.size, groups.size)
        assertEquals(groups.map { it.positionInRoot.y }.sorted(), groups.map { it.positionInRoot.y })
    }

    @Test
    fun theGuessIsAQuestionWithTwoAnswers() {
        open = "MSFT"
        show()
        val guess = card("MSFT").guess!!
        rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.SelectableGroup)).assert(hasContentDescription(guess.question))
        rule.onNodeWithText(guess.more).assertRole(Role.RadioButton).assertIsNotSelected().performClick()
        assertEquals(listOf(TodayGuess("MSFT", end, more = true, baseline = guess.baseline)), guesses)

        rule.runOnIdle { cards = cardsOf(TodayPageFixtures.quiet, TodayPageFixtures.memory.with(guesses.single())) }
        // The same answer again changes nothing; the other one does.
        rule.onNodeWithText(guess.more).assertIsSelected().performClick()
        assertEquals(1, guesses.size)
        rule.onNodeWithText(guess.less).assertIsNotSelected().performClick()
        assertEquals(listOf(true, false), guesses.map { it.more })
    }

    @Test
    fun everyStateHasAtMostTwoButtonsAndAllAreLargeEnough() {
        show(widthDp = 360, fontScale = 2f, reduced = true)
        for (set in listOf(quiet, cardsOf(TodayPageFixtures.view), seenResults, gaps)) for (one in set) {
            rule.runOnIdle {
                cards = set
                open = one.ticker
            }
            rule.waitForIdle()
            val buttons = withRole(Role.Button).fetchSemanticsNodes().size - set.size
            assertTrue("${one.ticker} ${one.state}: $buttons buttons", buttons in 1..2)
            rule.assertAllTouchTargetsAtLeast()
        }
        assertEquals(CardState.entries.toSet(), (quiet + seenResults + gaps).map { it.state }.toSet())
    }

    @Test
    fun aReminderIsSetAndTakenBack() {
        open = "JPM"
        show()
        rule.onNodeWithText(TodayPageCopy.REMIND).assertIsOff().performClick()
        assertEquals(setOf(card("JPM").reminder!!.id), reminders)
        rule.onNodeWithText(TodayPageCopy.REMINDED).assertIsOn().performClick()
        assertTrue(reminders.isEmpty())
    }

    @Test
    fun theAnnouncementOpensInTheBrowser() {
        open = "MSFT"
        show(seenResults)
        rule.onNodeWithText(TodayCardCopy.READ_ANNOUNCEMENT).performClick()
        assertEquals(listOf(card("MSFT").link), links)
        rule.onNodeWithText(TodayPageCopy.REMIND).assertDoesNotExist()
    }

    // ---- The engraving

    @Test
    fun newSalesAreEngravedOnceAndStay() {
        rule.mainClock.autoAdvance = false
        show(results)
        pass(400)
        assertTrue(seen.isEmpty())
        pass(1000)
        assertEquals(listOf("MSFT $end"), seen)
        val height = stackHeight()
        cards = seenResults
        pass(3000)
        assertEquals(1, seen.size)
        assertEquals(height, stackHeight())
        assertEquals(CardState.Arrived, card("MSFT").state)
    }

    @Test
    fun theOutcomeIsAnnouncedAfterTheEngraving() {
        rule.mainClock.autoAdvance = false
        show(results)
        pass(300)
        val outcome = card("MSFT").outcome!!.title
        head("MSFT").assertIsLiveRegion().assert(!hasContentDescription(outcome, substring = true))
        pass(1500)
        head("MSFT").assertIsLiveRegion().assert(hasContentDescription(outcome, substring = true))
        cards = seenResults
        pass(500)
        head("MSFT").assert(hasContentDescription(outcome, substring = true))
    }

    @Test
    fun aCardOutOfSightIsNotMarkedAsSeen() {
        show(results, above = 800)
        rule.waitForIdle()
        pass(4000)
        assertTrue(seen.isEmpty())
        rule.runOnIdle { list.requestScrollToItem(0, 500) }
        rule.waitForIdle()
        pass(2000)
        assertEquals(listOf("MSFT $end"), seen)
    }

    @Test
    fun withReducedMotionTheNumberIsThereAndSeenAtOnce() {
        rule.mainClock.autoAdvance = false
        show(results, reduced = true)
        pass(64)
        assertEquals(listOf("MSFT $end"), seen)
    }

    @Test
    fun thePagesBeadStartsTheEngraving() {
        rule.mainClock.autoAdvance = false
        val engraving = CardEngraving(beadFlies = true)
        show(results, engraving = engraving)
        pass(300)
        val at = engraving.rule
        assertNotNull(at)
        assertTrue("The rule starts at $at", at!!.x in 15f..40f && at.y in 200f..400f)
        engraving.start()
        pass(700)
        assertNull(engraving.rule)
        assertTrue(seen.isEmpty())
        pass(300)
        assertEquals(listOf("MSFT $end"), seen)
    }

    @Test
    fun withoutThePagesBeadTheCardStartsByItself() {
        rule.mainClock.autoAdvance = false
        val engraving = CardEngraving(beadFlies = true)
        show(results, engraving = engraving)
        pass(100)
        assertNotNull(engraving.rule)
        assertTrue(seen.isEmpty())
        // The card waits by the real clock, so this does too.
        rule.waitUntil(20_000) {
            rule.mainClock.advanceTimeByFrame()
            seen.isNotEmpty()
        }
        assertEquals(listOf("MSFT $end"), seen)
        assertNull(engraving.rule)
    }

    // ---- Colours

    @Test
    fun wordsReadOnEveryCard() {
        val t = TodayCardTokens
        fun ratio(ink: Color, paper: Color) = (ink.compositeOver(paper).luminance() + 0.05f) / (paper.luminance() + 0.05f)
        t.tones.forEachIndexed { i, tones ->
            for (paper in listOf(tones.light, tones.deep)) {
                assertTrue("card $i: ${ratio(t.inkSoft, paper)}", ratio(t.inkSoft, paper) >= 4.5f)
                assertTrue("card $i, a button's edge: ${ratio(t.outline, paper)}", ratio(t.outline, paper) >= 3f)
            }
            assertTrue("card $i, a filled button", ratio(t.ink, tones.deep) >= 4.5f)
        }
    }

    private companion object {
        const val STACK = "cards"
        /** The height of the window that a test runs in, and so of the page. */
        const val WINDOW = 768
    }
}
