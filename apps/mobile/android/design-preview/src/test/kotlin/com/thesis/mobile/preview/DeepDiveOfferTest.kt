package com.thesis.mobile.preview

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.screens.DeepDiveOfferScreen
import com.thesis.mobile.ui.screens.OfferDemo
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import com.thesis.mobile.ui.shell.RestoreTry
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

    @Test
    fun theLightsSayHowManyTestsFailAndTheTermsOpen() {
        offer = DeepDiveOffer("MSFT", OfferStep.ForSale, PRICE)
        var preview by mutableStateOf<OfferPreview?>(null)
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                DeepDiveOfferScreen(offer, onBuy = { bought++ }, onCheckAgain = { checked++ }, preview = preview)
            }
        }
        rule.onNodeWithText(DeepDiveOfferCopy.SALES).assertDoesNotExist()
        rule.onNodeWithText(DeepDiveOfferCopy.buy(PRICE)).assertHasClickAction()
        preview = MICROSOFT
        rule.waitForIdle()
        rule.onNodeWithContentDescription("Four warning lights, 1 on").assertExists()
        rule.onNodeWithText("One of four warning lights is on.\nWhich one?").assertExists()
        rule.onNodeWithText("$40 of every $100").assertExists()
        preview = MICROSOFT.copy(failed = 3, profitPer100 = -12, salesBefore = null, salesBeforeYears = null)
        rule.waitForIdle()
        rule.onNodeWithText("Three of four warning lights are on.\nWhich ones?").assertExists()
        rule.onNodeWithText("$12 on every $100").assertExists()
        rule.onNodeWithText(DeepDiveOfferCopy.TERMS_TITLE).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(DeepDiveOfferCopy.terms("Microsoft").first()).assertExists()
    }

    @Test
    fun aMissingValueEstimateIsSaidBeforeThePayment() {
        offer = DeepDiveOffer("MSFT", OfferStep.ForSale, PRICE)
        var preview by mutableStateOf<OfferPreview?>(null)
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                DeepDiveOfferScreen(offer, onBuy = {}, onCheckAgain = {}, preview = preview)
            }
        }
        // Not known (still loading, or a server that does not say it) and known to be there: nothing is said.
        for (quiet in listOf(null, MICROSOFT, MICROSOFT.copy(hasValueEstimate = true))) {
            preview = quiet
            rule.waitForIdle()
            rule.onNodeWithText(DeepDiveOfferCopy.NO_VALUE).assertDoesNotExist()
        }
        preview = MICROSOFT.copy(hasValueEstimate = false)
        rule.waitForIdle()
        rule.onNodeWithText(DeepDiveOfferCopy.NO_VALUE).assertExists()
        // Paid already: too late to say it.
        offer = DeepDiveOffer("MSFT", OfferStep.Confirming, PRICE)
        rule.waitForIdle()
        rule.onNodeWithText(DeepDiveOfferCopy.NO_VALUE).assertDoesNotExist()
    }

    @Test
    fun theTestVersionShowsTheScreenAndItsButtonOnlyClosesIt() {
        var open by mutableStateOf(true)
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) { if (open) OfferDemo(onClose = { open = false }) }
        }
        rule.onNodeWithContentDescription("Four warning lights, 1 on").assertExists()
        rule.onNodeWithText(DeepDiveOfferCopy.buy(PRICE)).performClick()
        rule.runOnIdle { assertEquals(false, open) }
    }

    @Test
    fun anEarlierPurchaseIsFoundByItsOrderNumber() {
        val orders = mutableListOf<String>()
        val failure = DeepDiveOfferCopy.restoreFailed(404, "purchase_not_found")
        offer = DeepDiveOffer("MSFT", OfferStep.ForSale, PRICE)
        var attempt by mutableStateOf<RestoreTry?>(null)
        val rotation = Rotation(rule)
        rotation.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                DeepDiveOfferScreen(offer, onBuy = {}, onCheckAgain = {}, restore = attempt, onRestore = { orders += it; attempt = RestoreTry() })
            }
        }
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE).performClick()
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_SEND).assertIsNotEnabled()
        rule.onNode(hasSetTextAction()).performTextInput("GPA.1234-5678-9012-34567")
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_SEND).performClick()
        // Turning the phone loses neither that it runs nor how it ended.
        rotation.turn()
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_BUSY).assertIsNotEnabled()
        attempt = RestoreTry(failure)
        rotation.turn()
        // It failed: the words say why, and the number is still there for another try.
        rule.onNodeWithText(failure).assertExists()
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_SEND).performClick()
        rule.waitForIdle()
        attempt = null
        rule.waitForIdle()
        assertEquals(List(2) { "GPA.1234-5678-9012-34567" }, orders)
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_BODY).assertDoesNotExist()
        // Never next to a payment that waits.
        offer = DeepDiveOffer("MSFT", OfferStep.Pending, PRICE)
        rule.waitForIdle()
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE).assertDoesNotExist()
    }

    companion object {
        const val PRICE = "€9.99"

        /** Microsoft's own numbers for the year to June 2026, as the server answers them. */
        val MICROSOFT = OfferPreview("MSFT", "Microsoft", 1, 0, "USD", 331_839_000_000.0, 40, 91_154_000_000.0, 10,
    questions = listOf(DeepDiveQuestion.StrongestArgument, DeepDiveQuestion.WhichLight, DeepDiveQuestion.GoodsAndBills))
    }
}
