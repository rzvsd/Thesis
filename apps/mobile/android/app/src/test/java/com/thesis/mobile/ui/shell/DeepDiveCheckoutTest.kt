package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.network.ProductApiException
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeepDiveCheckoutTest {
    private val sent = mutableListOf<Pair<DeepDiveKey, String>>()
    private val soldAs = mutableListOf<DeepDiveProduct>()
    private var owned: List<PlayPurchase> = emptyList()
    private var googleDown: OfferNotice? = null
    private var answer: () -> Boolean = { true }

    private val play = object : PlayPurchases {
        override suspend fun price(product: DeepDiveProduct): String =
            googleDown?.let { throw PlayStoreException(it) } ?: if (product.isUpdate) "€4.99" else "€9.99"
        override suspend fun owned(): List<PlayPurchase> = googleDown?.let { throw PlayStoreException(it) } ?: owned
    }
    private val checkout = DeepDiveCheckout(play, { dive, token, product -> sent += dive to token; soldAs += product; answer() }, pause = {})

    private fun purchase(token: String = "t1", dive: DeepDiveKey? = MSFT, user: String? = ME, paid: Boolean = true) =
        PlayPurchase(token, user, dive, paid)

    @Test
    fun aFoundPurchaseNamesItsReportOnlyWhenThatExists() {
        fun of(data: String) = restoredPurchase("msft", JSONObject("""{"data":{"ticker":"MSFT","status":"paid"$data}}"""))
        assertEquals("r-1", of(""","report_id":"r-1"""").reportId)
        assertNull(of("").reportId)
        assertNull(of(""","report_id":null""").reportId)
        assertNull(of(""","report_id":" """").reportId)
        assertEquals(DeepDiveKey("MSFT", "2025-FY"), of(""","period":"2025-FY"""").dive)
        assertEquals(MSFT, of(""","period":null""").dive)
    }

    private fun refused(code: String): () -> Boolean = { throw ProductApiException(400, "no", errorCode = code) }

    @Test
    fun nothingBoughtYetShowsGooglesPrice() = runBlocking {
        assertEquals(DeepDiveOffer("MSFT", OfferStep.ForSale, "€9.99"), checkout.open(MSFT, ME))
        assertTrue(sent.isEmpty())
    }

    @Test
    fun anUpdateHasItsOwnPriceAndIsHandedInAsWhatItWasBoughtAs() = runBlocking {
        val update = DeepDiveProduct.QuarterUpdate
        val offer = checkout.open(MSFT, ME, product = update)
        assertEquals(listOf("€4.99", update), listOf(offer?.price, offer?.product))
        owned = listOf(purchase().copy(product = update))
        assertNull(checkout.open(MSFT, ME, product = update))
        assertEquals(listOf(update), soldAs)
        // Waiting for its money it stays the update, so the next look does not ask the whole price.
        owned = listOf(purchase(paid = false).copy(product = update))
        assertEquals(update, checkout.open(MSFT, ME, product = update)?.product)
    }

    @Test
    fun aPaymentStillOnThePhoneStartsTheBuildInsteadOfAskingAgain() = runBlocking {
        owned = listOf(purchase())
        assertNull(checkout.open(MSFT, ME))
        assertEquals(listOf(MSFT to "t1"), sent)
    }

    @Test
    fun aPurchaseInGooglesListAndFreshIsSentOnce() = runBlocking {
        owned = listOf(purchase())
        assertEquals(setOf(MSFT), checkout.deliver(ME, listOf(purchase())).paid)
        assertEquals(1, sent.size)
    }

    @Test
    fun aFreshPurchaseIsSentEvenWhenGoogleDoesNotAnswer() = runBlocking {
        googleDown = OfferNotice.Offline
        assertEquals(setOf(MSFT), checkout.deliver(ME, listOf(purchase())).paid)
    }

    @Test
    fun aPaymentOfAnotherCompanyIsHandedInButThisOneIsStillForSale() = runBlocking {
        owned = listOf(purchase(dive = DeepDiveKey("KO")))
        assertEquals(OfferStep.ForSale, checkout.open(MSFT, ME)?.step)
        assertEquals(listOf(DeepDiveKey("KO") to "t1"), sent)
    }

    @Test
    fun aPaymentOpensOnlyThePeriodItIsFor() = runBlocking {
        val paid = DeepDiveKey("MSFT", "2025-FY")
        owned = listOf(purchase(dive = paid))
        val other = DeepDiveKey("MSFT", "2024-FY")
        assertEquals(DeepDiveOffer("MSFT", OfferStep.ForSale, "€9.99", period = "2024-FY"), checkout.open(other, ME))
        assertEquals(OfferStep.ForSale, checkout.open(MSFT, ME)?.step)
        assertNull(checkout.open(paid, ME))
        assertEquals(setOf(paid), sent.map { it.first }.toSet())
    }

    @Test
    fun aPaymentForTheCompanyIsAskedAboutBeforeAnotherPriceIsShown() = runBlocking {
        val newest = DeepDiveKey("MSFT", "2026-Q4")
        // Paid without a period, and the same Deep Dive picked by its name: only the server knows that they are one.
        owned = listOf(purchase())
        val first = checkout.open(newest, ME, newest = "2026-Q4", asked = false)
        assertEquals(DeepDiveOffer.of(newest), first)
        assertEquals("handed in before anything is asked", listOf(MSFT to "t1"), sent)
        // The server still wants a payment: that is the answer, also while Google goes on listing the old one.
        assertEquals(OfferStep.ForSale, checkout.open(newest, ME, newest = "2026-Q4", asked = true)?.step)
        owned = listOf(purchase(dive = DeepDiveKey("KO")))
        assertEquals("another company says nothing about it", OfferStep.ForSale, checkout.open(newest, ME, "2026-Q4", asked = false)?.step)
        owned = listOf(purchase(dive = newest))
        assertNull("paid under this very name", checkout.open(newest, ME, "2026-Q4", asked = false))
    }

    @Test
    fun whileAPaymentIsOpenTheNewestPeriodIsNotSoldUnderItsOtherName() = runBlocking {
        val newest = DeepDiveKey("MSFT", "2026-Q4")
        val older = DeepDiveKey("MSFT", "2024-FY")
        owned = listOf(purchase(paid = false))
        assertEquals(DeepDiveOffer.of(newest, OfferStep.Pending), checkout.open(newest, ME, "2026-Q4", asked = false))
        assertEquals("another period is another payment", OfferStep.ForSale, checkout.open(older, ME, "2026-Q4", asked = false)?.step)
        assertEquals("it may be the newest", OfferStep.Pending, checkout.open(older, ME, newest = null, asked = false)?.step)
        owned = listOf(purchase(dive = newest, paid = false))
        assertEquals("the other way round", OfferStep.Pending, checkout.open(MSFT, ME, "2026-Q4", asked = false)?.step)
        assertEquals(OfferStep.ForSale, checkout.open(older, ME, newest = null, asked = false)?.step)
        owned = listOf(purchase())
        answer = { throw IOException("offline") }
        assertEquals(OfferStep.Unconfirmed, checkout.open(newest, ME, "2026-Q4", asked = false)?.step)
    }

    @Test
    fun anOfferOpenedDuringAnotherPaymentStillNeedsItsPrice() {
        val other = DeepDiveKey("MSFT", "2024-FY")
        assertTrue(DeepDiveOffer.of(other).waitedFor(MSFT))
        assertFalse("the payment itself says what becomes of its own offer", DeepDiveOffer.of(MSFT).waitedFor(MSFT))
        assertFalse("it was asked for already", DeepDiveOffer.of(other, OfferStep.ForSale).waitedFor(MSFT))
    }

    @Test
    fun moneyNotReceivedYetIsPendingAndNotSent() = runBlocking {
        owned = listOf(purchase(paid = false))
        assertEquals(OfferStep.Pending, checkout.open(MSFT, ME)?.step)
        assertTrue(sent.isEmpty())
        assertTrue(checkout.deliver(ME).open)
    }

    @Test
    fun aPaymentTheServerCannotConfirmIsKeptAndNotSoldAgain() = runBlocking {
        owned = listOf(purchase())
        answer = { throw IOException("offline") }
        assertEquals(OfferStep.Unconfirmed, checkout.open(MSFT, ME)?.step)
        assertEquals(3, sent.size)
        answer = refused("purchase_check_unavailable")
        assertTrue(checkout.deliver(ME).open)
    }

    @Test
    fun aRefundedPurchaseIsForSaleAgain() = runBlocking {
        owned = listOf(purchase())
        answer = refused("purchase_not_valid")
        assertEquals(OfferStep.ForSale, checkout.open(MSFT, ME)?.step)
        assertFalse(checkout.deliver(ME).open)
    }

    @Test
    fun aPurchaseOfAnotherRecoveryCodeIsNeverSent() = runBlocking {
        owned = listOf(purchase(user = "someone-else"))
        val delivery = checkout.deliver(ME)
        assertTrue(delivery.otherCode)
        assertTrue(sent.isEmpty())
    }

    @Test
    fun anOfferSaysWhenThePaymentOnThisPhoneIsForAnotherCode() = runBlocking {
        owned = listOf(purchase(user = "someone-else"))
        val offer = checkout.open(MSFT, ME)
        assertEquals(OfferStep.ForSale, offer?.step)
        assertEquals(OfferNotice.OtherCode, offer?.notice)
    }

    @Test
    fun aSecondPaymentIsNeitherTriedForeverNorSilent() = runBlocking {
        owned = listOf(purchase())
        answer = refused("already_paid")
        val delivery = checkout.deliver(ME)
        assertEquals("asked once", 1, sent.size)
        assertFalse(delivery.open)
        assertEquals(OfferNotice.SecondPayment, delivery.notice)
        assertEquals("it was bought before: ask for the build", DeepDiveOffer.of(MSFT), checkout.open(MSFT, ME, asked = false))
    }

    @Test
    fun googleIsOpenedOnlyWhenTheServerStillWantsAPayment() = runBlocking {
        assertEquals(DeepDiveProduct.Full, stillForSale { throw ProductApiException(402, "Pay", errorCode = PAYMENT_REQUIRED) })
        assertEquals(
            DeepDiveProduct.QuarterUpdate,
            stillForSale { throw ProductApiException(402, "Pay", errorCode = PAYMENT_REQUIRED, product = "deep_dive_update_quarter") }
        )
        assertNull(stillForSale { })
        try {
            stillForSale { throw IOException("offline") }
            org.junit.Assert.fail("nobody pays on a guess")
        } catch (_: IOException) {
        }
    }

    @Test
    fun aStoreThatIsSilentWithAConnectionIsMissing() {
        assertEquals(OfferNotice.NoGooglePlay, silentStore(online = true))
        assertEquals(OfferNotice.Offline, silentStore(online = false))
    }

    @Test
    fun withoutGooglePlayThereIsNoPrice() = runBlocking {
        googleDown = OfferNotice.NoGooglePlay
        assertEquals(DeepDiveOffer("MSFT", OfferStep.Unavailable, notice = OfferNotice.NoGooglePlay), checkout.open(MSFT, ME))
    }

    private companion object {
        const val ME = "user-1"
        val MSFT = DeepDiveKey("MSFT")
    }

    /** R-6 */
    @Test
    fun `a refusal at Buy is the server's sentence, and only a lost connection is one`() {
        val offer = DeepDiveOffer("AAPL", OfferStep.ForSale, "€9.99")
        for (code in listOf(403, 503)) {
            val refused = offer.failedWith(com.thesis.mobile.network.ProductApiException(code, "Thesis is busy today."))
            assertEquals("Thesis is busy today.", refused.refusal)
            assertEquals(null, refused.notice)
        }
        val lost = offer.copy(refusal = "Thesis is busy today.").failedWith(java.io.IOException("reset"))
        assertEquals(OfferNotice.Offline, lost.notice)
        assertEquals(null, lost.refusal)
        assertEquals(OfferNotice.NoGooglePlay, offer.failedWith(PlayStoreException(OfferNotice.NoGooglePlay)).notice)
    }
}
