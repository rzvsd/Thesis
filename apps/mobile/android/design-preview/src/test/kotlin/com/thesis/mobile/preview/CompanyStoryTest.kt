package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.preview.fixtures.CompanyStoriesPreview
import com.thesis.mobile.preview.fixtures.CompanyStoryFixtures
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** The weekly company stories in use, and their button on Today. */
class CompanyStoryTest {
    @get:Rule
    val rule = createComposeRule()

    private val view = CompanyStoryFixtures.view
    private var closed = 0
    private val seen = mutableListOf<String>()
    private val opened = mutableListOf<String>()
    private val links = object : UriHandler {
        override fun openUri(uri: String) { opened += uri }
    }

    private fun set(width: Int = 412, height: Int = 915, fontScale: Float = 1f, content: @Composable () -> Unit) = rule.setContent {
        CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale), LocalUriHandler provides links) {
            ThesisTheme(mode = ThemeMode.Dark) { Box(Modifier.size(width.dp, height.dp).testTag("story")) { content() } }
        }
    }

    @Composable
    private fun Stories(view: StoriesView? = this.view, startAt: Int? = null, before: Set<String> = emptySet()) =
        CompanyStoriesPreview(view, startAt, before, onSeen = { seen += it }, onOpenCompany = { opened += it }, onClose = { closed++ })

    private fun title(text: String) = rule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, text)).assertExists()

    @Test
    fun everyStoryIsSeenOnceItIsInViewAndTheEndCloses() {
        set { Stories() }
        rule.waitForIdle()
        title("Card 1 of 5, Apple · this week")
        assertEquals(listOf("AAPL:2026-12-20"), seen)
        rule.onNodeWithText(CompanyStoryCopy.NEXT).assertRole(Role.Button).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(view.stories[1].headline).assertIsHeading().assertIsFocused()
        rule.onNodeWithTag("story").performTouchInput { swipeLeft(durationMillis = 100) }
        rule.waitForIdle()
        rule.onNodeWithText(CompanyStoryCopy.NEXT).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(TodayStoryCopy.TO_DONE).performClick()
        rule.waitForIdle()
        assertEquals(view.stories.map { it.id }, seen)
        rule.onNodeWithText(CompanyStoryCopy.END).assertIsHeading()
        rule.onNodeWithText(TodayStoryCopy.BACK_TO_TODAY).performClick()
        assertEquals(1, closed)
    }

    @Test
    fun itOpensAtTheFirstNewOne() {
        set { Stories(before = setOf("AAPL:2026-12-20", "JPM:2026-12-20")) }
        rule.onNodeWithText(view.stories[2].headline).assertIsHeading()
        title("Card 3 of 5, Microsoft · this week")
    }

    @Test
    fun theLinksLeadToTheReportAndTheCompanyWithoutTurningThePage() {
        set { Stories() }
        rule.onNodeWithText("Source: Yearly report (10-K), 30\u00A0October\u00A02026").assertRole(Role.Button).performClick()
        rule.onNodeWithText("Open Apple").performClick()
        rule.waitForIdle()
        assertEquals(listOf("https://www.sec.gov/ix?doc=1", "AAPL"), opened)
        title("Card 1 of 5, Apple · this week")
        rule.onNodeWithContentDescription("2022: 25¢, 2023: 25¢, 2024: 24¢, 2025: 27¢, 2026: 28¢").assertExists()
    }

    @Test
    fun manyPagesHaveACountAndNewOnesDoNotMoveYourPlace() {
        var stories by mutableStateOf(CompanyStoryFixtures.month.copy(stories = CompanyStoryFixtures.month.stories.drop(4)))
        set { Stories(stories, startAt = 1) }
        rule.waitForIdle()
        title("Card 2 of 13, JPMorgan · week of 13 December")
        stories = CompanyStoryFixtures.month
        rule.waitForIdle()
        title("Card 6 of 17, JPMorgan · week of 13 December")
    }

    @Test
    fun theLongestTextsCanBeReadToTheEnd() {
        set(360, 780, 1.3f) { Stories(CompanyStoryFixtures.long) }
        rule.waitForIdle()
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("Open Philip Morris International").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText(CompanyStoryFixtures.longest.headline).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun withoutAnAnswerItSaysSoAndLeadsBack() {
        var failed by mutableStateOf(false)
        var asked = 0
        set { CompanyStoriesPreview(null, failed = failed, onRefresh = { asked++ }, onClose = { closed++ }) }
        rule.onNodeWithText(CompanyStoryCopy.LOADING).assertExists()
        assertEquals(1, asked)
        failed = true
        rule.waitForIdle()
        rule.onNodeWithText(CompanyStoryCopy.LOAD_FAILED).assertExists()
        rule.onNodeWithText(TodayStoryCopy.BACK_TO_TODAY).performClick()
        assertEquals(1, closed)
    }

    private fun onToday(stories: StoriesView?, before: Set<String> = emptySet(), onOpen: () -> Unit = {}) {
        set { TodayPagePreview(TodayPageFixtures.quiet, stories = stories, storiesSeen = before, onOpenStories = { onOpen() }) }
        rule.waitForIdle()
        rule.onNodeWithText(TodayPageCopy.STORY).assertExists()
    }

    @Test
    fun todayHasAButtonThatCountsTheNewOnes() {
        var asked = 0
        onToday(view, setOf("AAPL:2026-12-20")) { asked++ }
        rule.onNodeWithText("3 new", useUnmergedTree = true).assertExists()
        rule.onNodeWithText(CompanyStoryCopy.BUTTON).assertRole(Role.Button).performClick()
        assertEquals(1, asked)
    }

    @Test
    fun todayCountsNothingWhenAllAreSeen() {
        onToday(view, view.stories.map { it.id }.toSet())
        rule.onNodeWithText(CompanyStoryCopy.BUTTON).assertExists()
        (0..4).forEach { rule.onNodeWithText("$it new", useUnmergedTree = true).assertDoesNotExist() }
    }

    @Test
    fun todaySaysWhenTheFirstOnesCome() {
        onToday(CompanyStoryFixtures.none)
        rule.onNodeWithText("company stories come on Sunday", substring = true).assertExists()
        rule.onNodeWithText(CompanyStoryCopy.BUTTON).assertDoesNotExist()
    }

    @Test
    fun todayIsAsItWasWithoutAnAnswer() {
        onToday(null)
        rule.onNodeWithText("stories", substring = true).assertDoesNotExist()
    }
}
