package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.BeforeBuyCopy
import com.thesis.mobile.ui.screens.NameAnchor
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** "Before you buy" on the company page (DECISIONS D24): there until the person has a Deep Dive, and its button asks for one. */
class BeforeYouBuyTest {

    @get:Rule
    val rule = createComposeRule()

    private var detail by mutableStateOf(NamesFixtures.detailNoReport)
    private var asked = 0

    private fun show(first: NameDetailView, scrollTo: NameAnchor? = null) {
        detail = first
        rule.setContent {
            NamesFixtures.Clocked {
                ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                    NameScreen(
                        padding = PaddingValues(),
                        ticker = detail.ticker,
                        detail = detail,
                        following = true,
                        now = NamesFixtures.now,
                        onBack = {},
                        scrollTo = scrollTo,
                        onBuildReport = { asked++ },
                    )
                }
            }
        }
    }

    @Test
    fun theButtonAsksForTheDeepDive() {
        show(NamesFixtures.detailNoReport.copy(beforeBuy = BeforeYouBuyRenders.MICROSOFT))
        rule.onNodeWithContentDescription("Four warning lights, 1 on").assertExists()
        rule.onNodeWithText(BeforeBuyCopy.SEE_ANSWERS).performClick()
        rule.runOnIdle { assertEquals(1, asked) }
    }

    @Test
    fun whoHasADeepDiveDoesNotSeeIt() {
        show(NamesFixtures.detail.copy(beforeBuy = BeforeYouBuyRenders.MICROSOFT))
        rule.onNodeWithText(BeforeBuyCopy.SEE_ANSWERS).assertDoesNotExist()
        rule.onNodeWithContentDescription("Four warning lights, 1 on").assertDoesNotExist()
    }

    @Test
    fun withoutQuestionsThereIsNoButton() {
        show(NamesFixtures.detailNoReport.copy(beforeBuy = BeforeYouBuyRenders.NVIDIA.copy(questions = emptyList())))
        rule.onNodeWithContentDescription("Four warning lights, 0 on").assertExists()
        rule.onNodeWithText(BeforeBuyCopy.SEE_ANSWERS).assertDoesNotExist()
        rule.onNodeWithText(BeforeBuyCopy.ANSWERED.uppercase()).assertDoesNotExist()
    }

    /** It stands above the notes: coming in late it would push away what the page was opened at. */
    @Test
    fun aLateAnswerDoesNotMoveAPageOpenedAtASection() {
        show(NamesFixtures.detailNoReport, scrollTo = NameAnchor.Why)
        rule.waitForIdle()
        detail = NamesFixtures.detailNoReport.copy(beforeBuy = BeforeYouBuyRenders.NVIDIA)
        rule.waitForIdle()
        rule.onNodeWithText(BeforeBuyCopy.SEE_ANSWERS).assertDoesNotExist()
    }
}
