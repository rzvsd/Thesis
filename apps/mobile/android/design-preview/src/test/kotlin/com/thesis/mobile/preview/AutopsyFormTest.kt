package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.screens.PurchaseForm
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** The purchase form of "What happened since I bought?": a price with two meanings is asked about, never guessed. */
class AutopsyFormTest {

    @get:Rule
    val rule = createComposeRule()

    private fun field(label: String) = rule.onNode(hasSetTextAction() and hasText(label, substring = true)).performScrollTo()

    @Test
    fun aPriceWithTwoMeaningsCannotBeSavedUntilItIsClear() {
        val saved = mutableListOf<PurchaseDraft>()
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    PurchaseForm(
                        purchase = null, pricesFrom = null, taken = emptyList(), today = LocalDate.of(2026, 12, 28),
                        onSave = { saved += it; null }, onSaved = {}, onCancel = null, onDelete = null,
                    )
                }
            }
        }
        field(AutopsyCopy.DAY).performTextInput("2")
        field(AutopsyCopy.MONTH).performTextInput("1")
        field(AutopsyCopy.YEAR).performTextInput("2025")
        field(AutopsyCopy.PAID).performTextInput("1.250")
        rule.onNodeWithText("Did you mean \$1,250 or \$1.25? Write 1250 or 1.25.").assertExists()
        rule.onNodeWithText(AutopsyCopy.SAVE).performScrollTo().assertIsNotEnabled().performClick()
        assertEquals(emptyList<PurchaseDraft>(), saved)

        field(AutopsyCopy.PAID).performTextReplacement("1250")
        rule.onNodeWithText("Did you mean", substring = true).assertDoesNotExist()
        rule.onNodeWithText(AutopsyCopy.SAVE).performScrollTo().assertIsEnabled().performClick()
        rule.waitForIdle()
        assertEquals(listOf(1250.0), saved.map { it.paid })
    }
}
