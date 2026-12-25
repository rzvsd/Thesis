package com.thesis.mobile.preview

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.screens.DeepDiveOfferScreen
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** The offer to buy a Deep Dive (DECISIONS D9): Google's price on the button, and never a second payment for one that waits. */
class DeepDiveOfferTest {

    @get:Rule
    val rule = createComposeRule()

    private var offer by mutableStateOf(DeepDiveOffer("MSFT", OfferStep.ForSale, PRICE))
    private var bought = 0
    private var checked = 0

    private fun show(first: DeepDiveOffer) {
        offer = first
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                DeepDiveOfferScreen(offer, onBuy = { bought++ }, onCheckAgain = { checked++ })
            }
        }
    }

    @Test
    fun theButtonCarriesGooglesPriceAndBuysOnce() {
        show(DeepDiveOffer("MSFT", OfferStep.ForSale, PRICE))
        rule.onNodeWithText(DeepDiveOfferCopy.buy(PRICE)).assertHasClickAction().performClick()
        assertEquals(1, bought)
    }

    @Test
    fun aPaymentThatWaitsCanOnlyBeCheckedAgain() {
        show(DeepDiveOffer("MSFT", OfferStep.Pending, PRICE))
        for (step in listOf(OfferStep.Pending, OfferStep.Unconfirmed)) {
            offer = DeepDiveOffer("MSFT", step, PRICE)
            rule.waitForIdle()
            rule.onNodeWithText(DeepDiveOfferCopy.buy(PRICE)).assertDoesNotExist()
            rule.onNodeWithText(DeepDiveOfferCopy.CHECK_AGAIN).performClick()
        }
        assertEquals(2, checked)
        assertEquals(0, bought)
    }

    @Test
    fun nothingCanBeBoughtWithoutAPrice() {
        show(DeepDiveOffer("MSFT", OfferStep.Unavailable, notice = OfferNotice.NoGooglePlay))
        rule.onNodeWithText(DeepDiveOfferCopy.notice(OfferNotice.NoGooglePlay)).assertExists()
        rule.onNodeWithText(DeepDiveOfferCopy.TRY_AGAIN).performClick()
        assertEquals(1, checked)
        assertEquals(0, bought)
    }

    private companion object {
        const val PRICE = "€9.99"
    }
}
