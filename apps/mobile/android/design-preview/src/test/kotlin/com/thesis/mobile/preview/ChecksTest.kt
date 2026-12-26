package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CheckBasis
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckReading
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.preview.fixtures.ChecksFixtures
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import kotlinx.coroutines.CompletableDeferred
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
    private var checks by mutableStateOf(ChecksFixtures.none)
    /** While set, a save waits for it. */
    private var server: CompletableDeferred<Unit>? = null
    private var room = Dp.Unspecified
    private val rotation = Rotation(rule)

    /** The page has a note field too. */
    private val line = hasSetTextAction() and hasText(ChecksCopy.LIMIT, substring = true)

    private fun page(first: CompanyChecksView) {
        checks = first
        rotation.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                NamesFixtures.Clocked {
                    Box(Modifier.heightIn(max = room)) {
                        // Not followed: checks do not need it.
                        NameScreen(
                            padding = PaddingValues(), ticker = "AAPL", detail = NamesFixtures.detail.copy(checks = checks), following = false,
                            now = NamesFixtures.now, onSaveCheck = { saves += checks.after(it); server?.await(); answer }, onShowMessage = { said += it },
                        )
                    }
                }
            }
        }
    }

    @Test
    fun everyRowIsOneSentence() {
        page(ChecksFixtures.three)
        rule.onNodeWithText("1 of your 3 checks holds").assertExists()
        rule.onNodeWithContentDescription("Operating margin above 40%: holds. 49.8% in the quarter to 30 Sep 2026, 46.3% the quarter before").assertExists()
        rule.onNodeWithContentDescription("Free cash flow above $70 billion: no longer holds. $67.0 billion in the 12 months to 30 Sep 2026, $71.6 billion a quarter earlier").assertExists()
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
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsDisplayed().performClick()
        rule.waitForIdle()
        assertEquals(listOf(listOf(CheckDraft(null, "operating_margin", "above", 45.0))), saves)
        assertEquals(listOf(ChecksCopy.SAVED), said)
        rule.onNodeWithText(ChecksCopy.SAVE).assertDoesNotExist()
    }

    @Test
    fun theKeyboardLeavesTheSaveButton() {
        // What is left of a phone's page above a number keyboard.
        room = 360.dp
        page(ChecksFixtures.none)
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        rule.onNodeWithContentDescription("Operating margin, 49.8%").performScrollTo().performClick()
        rule.onNode(line).performScrollTo().performTextReplacement("40")
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsDisplayed().performClick()
        rule.waitForIdle()
        assertEquals(40.0, saves.single().single().limit, 0.0)
    }

    @Test
    fun aLineThatIsAlreadyCrossedDoesNotPromiseAFall() {
        page(ChecksFixtures.none)
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        rule.onNodeWithContentDescription("Operating margin, 49.8%").performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("60")
        rule.onNodeWithText(ChecksCopy.BROKEN_NOW).assertExists()
        rule.onNodeWithText("Thesis tells you when", substring = true).assertDoesNotExist()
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
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsDisplayed().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("No connection.").assertExists()
        rule.onNodeWithText("42,5").assertExists()
        answer = null
        rule.onNodeWithText(CompanyCopy.TRY_AGAIN).assertIsDisplayed().performClick()
        rule.waitForIdle()
        assertEquals(listOf(42.5, 42.5), saves.map { it.single().limit })
    }

    @Test
    fun aRowOpensToChangeOrRemoveIt() {
        page(ChecksFixtures.three)
        val row = "Operating margin above 40%: holds. 49.8% in the quarter to 30 Sep 2026, 46.3% the quarter before"
        rule.onNodeWithContentDescription(row).performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("42")
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsDisplayed().performClick()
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
    fun oneThatWasBrokenBeforeDoesNotSayNoLonger() {
        page(ChecksFixtures.none.copy(checks = listOf(ChecksFixtures.cashNear), behind = true))
        rule.onNodeWithText("Your check does not hold").assertExists()
        rule.onNodeWithContentDescription("Free cash flow above $67 billion: does not hold. $66.987 billion in the 12 months to 30 Sep 2026, $66.4 billion a quarter earlier").assertExists()
        rule.onNodeWithText(ChecksCopy.BEHIND).assertExists()
    }

    @Test
    fun aLineSavedWhileThePhoneTurnsClosesThePanel() {
        server = CompletableDeferred()
        page(ChecksFixtures.none)
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        rule.onNodeWithContentDescription("Operating margin, 49.8%").performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("40")
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsDisplayed().performClick()
        rule.waitForIdle()
        rotation.turn()
        rule.onNodeWithText(ChecksCopy.SAVE).assertExists()
        // The ViewModel's save ends after the old page is gone.
        checks = ChecksFixtures.none.copy(checks = listOf(ChecksFixtures.margin))
        rule.waitForIdle()
        rule.onNodeWithText(ChecksCopy.SAVE).assertDoesNotExist()
        assertEquals(listOf(ChecksCopy.SAVED), said)
    }

    @Test
    fun theUnitStaysWhileThePanelIsOpen() {
        fun cash(value: Double) = ChecksFixtures.none.copy(
            readings = ChecksFixtures.none.readings + (CheckMetric.FreeCashFlow to CheckReading(value, "2026-09-30", CheckBasis.TwelveMonths)),
        )
        page(cash(950.0))
        rule.onNodeWithText(ChecksCopy.ADD).performScrollTo().performClick()
        rule.onNodeWithContentDescription("Free cash flow, $950 million").performScrollTo().performClick()
        rule.onNode(line).performTextReplacement("920")
        checks = cash(1_050.0)
        rotation.turn()
        rule.onNodeWithText("Thesis tells you when it falls below $920 million.").assertExists()
        rule.onNode(line).performTextReplacement("1.500")
        rule.onNodeWithText("Write 1500 or 1.5.").assertExists()
        rule.onNodeWithText(ChecksCopy.SAVE).assertIsNotEnabled()
    }

    @Test
    fun fiveIsTheMost() {
        page(ChecksFixtures.three.copy(maxChecks = 3))
        rule.onNodeWithText(ChecksCopy.full(3)).assertExists()
        assertEquals(0, rule.onAllNodesWithText(ChecksCopy.ADD).fetchSemanticsNodes().size)
    }
}
