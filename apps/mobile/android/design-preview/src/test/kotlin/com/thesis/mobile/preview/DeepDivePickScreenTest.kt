package com.thesis.mobile.preview

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.screens.DeepDivePickScreen
import com.thesis.mobile.ui.shell.PeriodsProblem
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** "Which Deep Dive?" (DECISIONS D21): the newest is picked, and the button does what it says. */
class DeepDivePickScreenTest {

    @get:Rule
    val rule = createComposeRule()

    private var periods by mutableStateOf<PeriodsState?>(DeepDivePickRenders.APPLE)
    private val started = mutableListOf<String?>()
    private val opened = mutableListOf<String>()
    private var retried = 0

    private fun show(owned: Map<String, String> = emptyMap()) = rule.setContent {
        ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
            DeepDivePickScreen(
                ticker = "AAPL", periods = periods, owned = owned,
                onStart = { started += it }, onOpen = { opened += it }, onRetry = { retried++ },
            )
        }
    }

    private fun row(name: String) = rule.onNode(isSelectable() and hasText(name))

    @Test
    fun theNewestIsPickedAndEachSideKeepsItsOwnPick() {
        show()
        row("Q3 2026").assertIsSelected()
        rule.onNodeWithText("Get the Deep Dive on Q3 2026").performClick()
        row("Q1 2026").performScrollTo().performClick()
        rule.onNodeWithText(PeriodCopy.YEAR).performScrollTo().performClick()
        row("2025").assertIsSelected()
        rule.onNodeWithText("Get the Deep Dive on 2025").performClick()
        rule.onNodeWithText(PeriodCopy.QUARTER).performClick()
        rule.onNodeWithText("Get the Deep Dive on Q1 2026").performClick()
        assertEquals(listOf<String?>("2026-Q3", "2025-FY", "2026-Q1"), started)
    }

    @Test
    fun whatThePersonHasOpens() {
        show(owned = mapOf("2026-Q3" to "rep-1"))
        rule.onNodeWithText(PeriodCopy.HAVE_IT).assertExists()
        rule.onNodeWithText(PeriodCopy.OPEN).performClick()
        assertEquals(listOf("rep-1"), opened)
        assertEquals(emptyList<String?>(), started)
    }

    @Test
    fun withoutAListTheNewestCanStillBeAskedFor() {
        periods = PeriodsState("AAPL", problem = PeriodsProblem.Offline)
        show()
        rule.onNodeWithText(KitCopy.TRY_AGAIN).performClick()
        assertEquals(1, retried)
        // Offline nothing can be asked for.
        rule.onNodeWithText(PeriodCopy.GET_NEWEST).assertDoesNotExist()
        periods = PeriodsState("AAPL", problem = PeriodsProblem.SecUnavailable)
        rule.waitForIdle()
        rule.onNodeWithText(PeriodCopy.GET_NEWEST).performClick()
        assertEquals(listOf<String?>(null), started)
        periods = PeriodsState("AAPL", problem = PeriodsProblem.UnknownCompany)
        rule.waitForIdle()
        rule.onNodeWithText(PeriodCopy.GET_NEWEST).assertDoesNotExist()
    }
}
