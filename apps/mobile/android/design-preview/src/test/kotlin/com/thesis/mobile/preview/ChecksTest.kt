package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.preview.fixtures.ChecksFixtures
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** "Your checks": what is read out, and adding, changing and removing a check. */
class ChecksTest {

    @get:Rule
    val rule = createComposeRule()

    private val saves = mutableListOf<List<CheckDraft>>()
    private val said = mutableListOf<String>()
    private var answer: String? = null

    /** The page has a note field too. */
    private val line = hasSetTextAction() and hasText(ChecksCopy.LIMIT, substring = true)

    private fun page(first: CompanyChecksView) {
        val checks by mutableStateOf(first)
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                NamesFixtures.Clocked {
                    // Not followed: checks do not need it.
                    NameScreen(
                        padding = PaddingValues(), ticker = "AAPL", detail = NamesFixtures.detail.copy(checks = checks), following = false,
                        now = NamesFixtures.now, onSaveChecks = { saves += it; answer }, onShowMessage = { said += it },
                    )
                }
            }
        }
    }

    @Test
    fun everyRowIsOneSentence() {
        page(ChecksFixtures.three)
        rule.onNodeWithText("1 of your 3 checks holds").assertExists()
        rule.onNodeWithContentDescription("Operating margin above 40%: holds. 49.8% in the quarter to 30 Sep 2026").assertExists()
        rule.onNodeWithContentDescription("Free cash flow above $70 billion: no longer holds. $67.0 billion in the 12 months to 30 Sep 2026").assertExists()
        rule.onNodeWithContentDescription("Profit growth above 5%: not reported. ${ChecksCopy.missing(CheckMetric.ProfitGrowth)}").assertExists()
    }

    @Test
    fun aCheckIsAddedWithALineNearToday() {
        page(ChecksFixtures.none)
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        // Not reported: there to see, not to choose.
        rule.onNodeWithText("Not reported. ${ChecksCopy.missing(CheckMetric.ProfitGrowth)}").fetchSemanticsNode().let {
            assertEquals(false, it.config.contains(SemanticsActions.OnClick))
        }
        rule.onNodeWithContentDescription("Operating margin, 49.8%").performScrollTo().performClick()
        rule.onNodeWithText(ChecksCopy.direction(CheckDirection.Below)).performClick()
        rule.onNodeWithText("Thesis tells you when it rises above 55%.").assertExists()
        rule.onNodeWithText(ChecksCopy.direction(CheckDirection.Above)).performClick()
        rule.onNodeWithText("Thesis tells you when it falls below 45%.").assertExists()
        rule.onNodeWithText(ChecksCopy.SAVE).performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(listOf(listOf(CheckDraft(null, "operating_margin", "above", 45.0))), saves)
        assertEquals(listOf(ChecksCopy.SAVED), said)
        rule.onNodeWithText(ChecksCopy.SAVE).assertDoesNotExist()
    }

    @Test
    fun aFailedSaveKeepsWhatWasTyped() {
        answer = "No connection."
        page(ChecksFixtures.none)
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        rule.onNodeWithContentDescription("Operating margin, 49.8%").performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("x")
        rule.onNodeWithText(ChecksCopy.NOT_A_NUMBER).assertExists()
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsNotEnabled()
        rule.onNode(line).performTextReplacement("42,5")
        rule.onNodeWithText(ChecksCopy.SAVE).performScrollTo().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("No connection.").assertExists()
        rule.onNodeWithText("42,5").assertExists()
        answer = null
        rule.onNodeWithText(CompanyCopy.TRY_AGAIN).performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(listOf(42.5, 42.5), saves.map { it.single().limit })
    }

    @Test
    fun aRowOpensToChangeOrRemoveIt() {
        page(ChecksFixtures.three)
        val row = "Operating margin above 40%: holds. 49.8% in the quarter to 30 Sep 2026"
        rule.onNodeWithContentDescription(row).performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("42")
        rule.onNodeWithText(ChecksCopy.SAVE).performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(CheckDraft("c1", "operating_margin", "above", 42.0), saves.last().first())
        assertEquals(3, saves.last().size)
        rule.onNodeWithContentDescription(row).performScrollTo().performClick()
        rule.onNodeWithText(ChecksCopy.REMOVE).performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals(listOf("c2", "c3"), saves.last().map { it.id })
        assertEquals(ChecksCopy.REMOVED, said.last())
    }

    @Test
    fun fiveIsTheMost() {
        page(ChecksFixtures.three.copy(maxChecks = 3))
        rule.onNodeWithText(ChecksCopy.full(3)).assertExists()
        assertEquals(0, rule.onAllNodesWithText(ChecksCopy.ADD).fetchSemanticsNodes().size)
    }
}
