package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** Taps, targets and headings of the Today page, its calendar and its story. */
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

    @Test
    fun theFreshestCompanyLeadsAndItsCardOpens() {
        var opened: String? = null
        set { TodayPagePreview(onOpenName = { opened = it }) }
        // Links inside the letter's sentence are as tall as their line (they carry no role); the rest is 48 dp.
        rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Role)).assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("NVIDIA has news.").assertIsHeading()
        val open = TodayPageCopy.open("NVIDIA")
        rule.onNodeWithText(open).assertDoesNotExist()
        rule.onNodeWithText(TodayPageCopy.NEWS_TODAY, substring = true).assertRole(Role.Button).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(open).performClick()
        assertEquals("NVDA", opened)
    }

    @Test
    fun theLettersWordsOpenACompanyAndADate() {
        var opened: String? = null
        set { TodayPagePreview(onOpenName = { opened = it }) }
        val letter = rule.onNodeWithText("published news today", substring = true)
            .fetchSemanticsNode().config[SemanticsProperties.Text].single()
        val links = letter.getLinkAnnotations(0, letter.length).map { it.item as LinkAnnotation.Clickable }.associateBy { it.tag }
        fun tap(tag: String) = rule.runOnIdle { links.getValue(tag).let { it.linkInteractionListener!!.onClick(it) } }
        tap("name:NVDA")
        assertEquals("NVDA", opened)
        tap("date:pce-1")
        rule.waitForIdle()
        rule.onNodeWithText("How fast prices rose in November.").assertExists()
    }

    @Test
    fun aDayOpensItsDateAndSetsAReminder() {
        val set = mutableListOf<String>()
        set {
            var reminders by remember { mutableStateOf(emptySet<String>()) }
            TodayPagePreview(reminders = reminders, onSetReminder = { r, on ->
                set += "${r.id} ${r.day} $on"
                reminders = if (on) reminders + r.id else reminders - r.id
            })
        }
        rule.onNode(vertical).performScrollToNode(hasText(TodayPageCopy.OPEN_CALENDAR))
        rule.onNodeWithContentDescription("Wednesday 30 December: Fed meeting notes").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Wednesday 30 December, 21:00").assertExists()
        rule.onNodeWithText(TodayPageCopy.REMIND).performScrollTo().performClick()
        rule.onNodeWithText(TodayPageCopy.REMINDED).assertIsOn()
        assertEquals(listOf("fed-notes 2026-12-30 true"), set)
    }

    @Test
    fun withoutCompaniesThePageOffersToAddOne() {
        var add = 0
        set { TodayPagePreview(TodayPageFixtures.noCompanies, onAddName = { add++ }) }
        rule.onNodeWithText(TodayPageCopy.NO_COMPANIES_HEADLINE).assertExists()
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
        rule.onNodeWithText("Fed interest rate decision").assertExists()
    }

    @Test fun theCalendarFitsASmallPhoneWithLargeText() {
        set(widthDp = 360, heightDp = 780, fontScale = 2f) { TodayCalendarPreview() }
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun theStoryRunsThroughItsCardsAndCloses() {
        var closed = 0
        set { TodayStoryPreview(reminders = setOf("fed-notes"), onClose = { closed++ }) }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("NVIDIA has news.").assertIsHeading()
        val passed = listOf(
            TodayPageCopy.TO_COMPANIES to "One of your four companies has news.",
            TodayPageCopy.TO_COMING to "The date to remember is 30 December.",
            TodayPageCopy.TO_DATES to TodayPageCopy.STORY_TAP_A_DAY,
            TodayPageCopy.TO_DONE to TodayPageCopy.STORY_UP_TO_DATE,
        )
        passed.forEach { (button, headline) ->
            rule.onNodeWithText(button).performClick()
            rule.waitForIdle()
            rule.onNodeWithText(headline).assertIsHeading()
        }
        rule.onNodeWithText("We will remind you of 1 date.", substring = true).assertExists()
        rule.onNodeWithText(TodayPageCopy.BACK_TO_TODAY).performClick()
        assertEquals(1, closed)
    }

    @Test
    fun theStoryCardsHaveNamesForAScreenReader() {
        set { TodayStoryPreview() }
        rule.onNodeWithContentDescription("Card 4 of 5, ${TodayPageCopy.STORY_DATES}").performClick()
        rule.waitForIdle()
        rule.onNodeWithContentDescription("Friday 25 December: US market closed").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Christmas Day.").assertExists()
        assertTrue(rule.onAllNodes(hasText(TodayPageCopy.REMIND)).fetchSemanticsNodes().isNotEmpty())
    }
}
