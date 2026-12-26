package com.thesis.mobile.ui.shell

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
    private val sent = mutableListOf<Pair<String, String>>()
    private var owned: List<PlayPurchase> = emptyList()
    private var googleDown: OfferNotice? = null
    private var answer: () -> Boolean = { true }

    private val play = object : PlayPurchases {
        override suspend fun price(): String = googleDown?.let { throw PlayStoreException(it) } ?: "€9.99"
        override suspend fun owned(): List<PlayPurchase> = googleDown?.let { throw PlayStoreException(it) } ?: owned
    }
    private val checkout = DeepDiveCheckout(play, { ticker, token -> sent += ticker to token; answer() }, pause = {})

    private fun purchase(token: String = "t1", ticker: String? = "MSFT", user: String? = ME, paid: Boolean = true) =
        PlayPurchase(token, user, ticker, paid)

    @Test
    fun aFoundPurchaseNamesItsReportOnlyWhenThatExists() {
        fun of(data: String) = restoredReportId(JSONObject("""{"data":{"ticker":"MSFT","status":"paid"$data}}"""))
        assertEquals("r-1", of(""","report_id":"r-1""""))
        assertNull(of(""))
        assertNull(of(""","report_id":null"""))
        assertNull(of(""","report_id":" """"))
    }

    private fun refused(code: String): () -> Boolean = { throw ProductApiException(400, "no", errorCode = code) }

    @Test
    fun nothingBoughtYetShowsGooglesPrice() = runBlocking {
        assertEquals(DeepDiveOffer("MSFT", OfferStep.ForSale, "€9.99"), checkout.open("MSFT", ME))
        assertTrue(sent.isEmpty())
    }

    @Test
    fun aPaymentStillOnThePhoneStartsTheBuildInsteadOfAskingAgain() = runBlocking {
        owned = listOf(purchase())
        assertNull(checkout.open("MSFT", ME))
        assertEquals(listOf("MSFT" to "t1"), sent)
    }

    @Test
    fun aPurchaseInGooglesListAndFreshIsSentOnce() = runBlocking {
        owned = listOf(purchase())
        assertEquals(setOf("MSFT"), checkout.deliver(ME, listOf(purchase())).paid)
        assertEquals(1, sent.size)
    }

    @Test
    fun aFreshPurchaseIsSentEvenWhenGoogleDoesNotAnswer() = runBlocking {
        googleDown = OfferNotice.Offline
        assertEquals(setOf("MSFT"), checkout.deliver(ME, listOf(purchase())).paid)
    }

    @Test
    fun aPaymentOfAnotherCompanyIsHandedInButThisOneIsStillForSale() = runBlocking {
        owned = listOf(purchase(ticker = "KO"))
        assertEquals(OfferStep.ForSale, checkout.open("MSFT", ME)?.step)
        assertEquals(listOf("KO" to "t1"), sent)
    }

    @Test
    fun moneyNotReceivedYetIsPendingAndNotSent() = runBlocking {
        owned = listOf(purchase(paid = false))
        assertEquals(OfferStep.Pending, checkout.open("MSFT", ME)?.step)
        assertTrue(sent.isEmpty())
        assertTrue(checkout.deliver(ME).open)
    }

    @Test
    fun aPaymentTheServerCannotConfirmIsKeptAndNotSoldAgain() = runBlocking {
        owned = listOf(purchase())
        answer = { throw IOException("offline") }
        assertEquals(OfferStep.Unconfirmed, checkout.open("MSFT", ME)?.step)
        assertEquals(3, sent.size)
        answer = refused("purchase_check_unavailable")
        assertTrue(checkout.deliver(ME).open)
    }

    @Test
    fun aRefundedPurchaseIsForSaleAgain() = runBlocking {
        owned = listOf(purchase())
        answer = refused("purchase_not_valid")
        assertEquals(OfferStep.ForSale, checkout.open("MSFT", ME)?.step)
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
    fun withoutGooglePlayThereIsNoPrice() = runBlocking {
        googleDown = OfferNotice.NoGooglePlay
        assertEquals(DeepDiveOffer("MSFT", OfferStep.Unavailable, notice = OfferNotice.NoGooglePlay), checkout.open("MSFT", ME))
    }

    private companion object {
        const val ME = "user-1"
    }
}
