package com.thesis.mobile.preview

import com.thesis.mobile.ui.copy.Words
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.swipeDown
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.TodayLandCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import java.time.Duration
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** Taps, targets and headings of the Today page and its calendar. */
class TodayPageTest {

    @get:Rule
    val rule = createComposeRule()

    private val vertical = hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)

    private fun set(widthDp: Int = 412, heightDp: Int = 915, fontScale: Float = 1f, content: @Composable () -> Unit) {
        rule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
                ThesisTheme(mode = ThemeMode.Dark) { Box(Modifier.size(widthDp.dp, heightDp.dp)) { content() } }
            }
        }
    }

    private fun card(name: String) = hasContentDescription(name, substring = true) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)

    /** Taps the link [tag] in the letter's sentence. */
    private fun tapInLetter(tag: String) {
        val letter = rule.onNode(SemanticsMatcher("has the link $tag") { node ->
            node.config.getOrNull(SemanticsProperties.Text).orEmpty().any { t -> t.links().any { it.tag == tag } }
        }).fetchSemanticsNode().config[SemanticsProperties.Text].single()
        rule.runOnIdle { letter.links().first { it.tag == tag }.let { it.linkInteractionListener!!.onClick(it) } }
        rule.waitForIdle()
    }

    private fun AnnotatedString.links() = getLinkAnnotations(0, length).map { it.item }.filterIsInstance<LinkAnnotation.Clickable>()

    @Test
    fun theHeadlineIsWholeAndEveryTargetIsLargeEnough() {
        set { TodayPagePreview() }
        // Links inside the letter's sentence are as tall as their line (they carry no role); the rest is 48 dp.
        rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Role)).assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("NVIDIA has news.").assertIsHeading()
        rule.onNodeWithText("US market opens at 16:30").assertExists()
    }

    @Test
    fun aCompanyInTheLetterOpensItsCard() {
        var opened: String? = null
        set { TodayPagePreview(onOpenName = { opened = it }) }
        tapInLetter("name:JPM")
        rule.onNode(card("JPMorgan")).assertIsDisplayed()
        rule.onNodeWithText(TodayPageCopy.open("JPMorgan")).performScrollTo().performClick()
        assertEquals("JPM", opened)
    }

    @Test
    fun aCardThatIsAlreadyOpenComesBackIntoView() {
        // JPMorgan's card is the second, and only the first shows below the letter on a phone.
        set { TodayPagePreview() }
        val open = rule.onNodeWithText(TodayPageCopy.open("JPMorgan"))
        tapInLetter("name:JPM")
        open.assertIsDisplayed()
        rule.onNode(vertical).performTouchInput { swipeDown(startY = top + 200f, endY = bottom - 100f, durationMillis = 600) }
        rule.waitForIdle()
        open.assertIsNotDisplayed()
        tapInLetter("name:JPM")
        open.assertIsDisplayed()
    }

    @Test
    fun aCompanyWithoutACardOpensItsPage() {
        var opened: String? = null
        // News of five days ago that you have not seen, at a company too far down to have a card.
        val news = TodayNewsView(false, "published news", TodayPageFixtures.clock.instant().minus(Duration.ofDays(5)))
        val view = TodayPageFixtures.many.let { many ->
            many.copy(companies = many.companies.map { if (it.ticker == "NVDAC") it.copy(news = listOf(news), nextResults = null) else it })
        }
        val memory = TodayPageFixtures.memory.copy(lookedAt = news.at.minusSeconds(60))
        set { TodayPagePreview(view, memory = memory, onOpenName = { opened = it }) }
        tapInLetter("name:NVDAC")
        assertEquals("NVDAC", opened)
    }

    @Test
    fun theStoryOpensFromThePlaceOfItsButton() {
        var place: Rect? = null
        set { TodayPagePreview(onOpenStory = { place = it }) }
        val button = rule.onNodeWithText(TodayPageCopy.STORY)
        button.performClick()
        assertEquals(button.fetchSemanticsNode().boundsInWindow, place)
    }

    @Test
    fun theBusiestDaysShowThemselvesInTheLandscape() {
        set { TodayPagePreview() }
        rule.onNode(vertical).performScrollToNode(hasContentDescription(TodayPageCopy.SHOW_DAYS))
        rule.onNodeWithText("Your busiest days are 27 and 28 January.").assertIsHeading()
        rule.onNodeWithContentDescription(TodayPageCopy.SHOW_DAYS).performClick()
        rule.waitForIdle()
        rule.onNodeWithContentDescription(TodayLandCopy.LAND).assertIsDisplayed()
        rule.onNodeWithText("Microsoft results").assertIsDisplayed()
    }

    @Test
    fun aDateAheadCanBeRemindedOf() {
        val set = mutableListOf<String>()
        set {
            var reminders by remember { mutableStateOf(emptySet<String>()) }
            TodayPagePreview(reminders = reminders, onSetReminder = { r, on ->
                set += "${r.id} ${r.day} $on"
                reminders = if (on) reminders + r.id else reminders - r.id
            })
        }
        rule.onNodeWithContentDescription(TodayLandCopy.NEXT).performScrollTo()
        repeat(4) {
            if (rule.onAllNodesWithText("Fed meeting notes").fetchSemanticsNodes().isEmpty()) {
                rule.onNodeWithContentDescription(TodayLandCopy.NEXT).performClick()
                rule.waitForIdle()
            }
        }
        rule.onNodeWithText(TodayPageCopy.REMIND).performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(listOf("fed-notes:2026-12-30 2026-12-30 true"), set)
    }

    @Test
    fun newSalesAreEngravedOnceTheirCardIsInSight() {
        val seen = mutableListOf<String>()
        set {
            var memory by remember { mutableStateOf(TodayPageFixtures.resultsMemory) }
            TodayPagePreview(
                TodayPageFixtures.results, memory = memory, clock = TodayPageFixtures.resultsClock,
                onSalesSeen = { ticker, end ->
                    seen += "$ticker $end"
                    memory = memory.salesSeen(ticker, end, LocalDate.parse("2027-01-27"))
                },
            )
        }
        rule.waitForIdle()
        assertEquals("not while the card is below the window", emptyList<String>(), seen)
        rule.onNode(vertical).performScrollToNode(hasContentDescription(TodayPageCopy.SHOW_DAYS))
        rule.waitForIdle()
        assertEquals(listOf("MSFT 2026-12-31"), seen)
    }

    @Test
    fun withoutCompaniesThePageOffersToAddOne() {
        var add = 0
        set { TodayPagePreview(TodayPageFixtures.noCompanies, onAddName = { add++ }) }
        rule.onNodeWithText(TodayPageCopy.NO_COMPANIES_HEADLINE).assertExists()
        rule.onNode(vertical).performScrollToNode(hasText(TodayPageCopy.ADD_COMPANY))
        rule.onNodeWithText(TodayPageCopy.ADD_COMPANY).performClick()
        assertEquals(1, add)
    }

    @Test
    fun aFailedLoadCanBeTriedAgainAndKeepsAnOlderCopy() {
        var tries = 0
        var held by mutableStateOf<com.thesis.mobile.model.TodayView?>(null)
        set { TodayPagePreview(held, failed = true, onRefresh = { tries++ }) }
        rule.onNodeWithText(KitCopy.TRY_AGAIN).performClick()
        assertEquals(1, tries)
        held = TodayPageFixtures.view
        rule.waitForIdle()
        rule.onNodeWithText("Could not refresh", substring = true).assertExists()
        rule.onNodeWithText("NVIDIA has news.").assertExists()
    }

    @Test
    fun theCalendarMovesThroughSixWeeksAndOpensADate() {
        set { TodayCalendarPreview() }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("18 Jan to 29 Jan").performClick()
        rule.waitForIdle()
        rule.onNodeWithContentDescription("Microsoft results, Expected Wednesday 27 January").performScrollTo().assertRole(Role.Button).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(TodayPageCopy.ALSO).assertExists()
        rule.onNodeWithText("Fed decides on interest rates").assertExists()
    }

    @Test fun theCalendarFitsASmallPhoneWithLargeText() {
        set(widthDp = 360, heightDp = 780, fontScale = 2f) { TodayCalendarPreview() }
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun theDoorsAtTheEndOpenTheWeekAndTheMarketPressure() {
        val opened = mutableListOf<String>()
        var level by mutableStateOf<String?>("Normal")
        set {
            TodayPagePreview(
                onOpenPulse = { opened += "markets" }, onOpenWeek = { opened += "week" },
                onOpenPressure = { opened += "pressure" }, pressure = level,
            )
        }
        listOf(TodayPageCopy.MARKETS, Words.YOUR_WEEK, Words.MARKET_PRESSURE).forEach {
            rule.onNode(vertical).performScrollToNode(hasText(it))
            rule.onNodeWithText(it).performScrollTo().assertRole(Role.Button).performClick()
            rule.waitForIdle()
        }
        assertEquals(listOf("markets", "week", "pressure"), opened)
        rule.onNodeWithText("Latest level: Normal.", substring = true).assertExists()
        // Not loaded: the door says what the page is, and no level.
        level = null
        rule.waitForIdle()
        rule.onNodeWithText("Latest level", substring = true).assertDoesNotExist()
        rule.onNodeWithText(TodayPageCopy.pressureHow(null), substring = true).assertExists()
    }
}
