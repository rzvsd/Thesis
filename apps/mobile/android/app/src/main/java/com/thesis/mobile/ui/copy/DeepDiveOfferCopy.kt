package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferStep

/**
 * Copy of the offer to buy one Deep Dive (docs/rebuild/DECISIONS.md D9). The price is always Google Play's own text.
 * Sentence case, no em dashes, no "!", nothing that reads as advice.
 */
object DeepDiveOfferCopy {
    fun title(step: OfferStep): String = when (step) {
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable -> "One report, one payment"
        OfferStep.Confirming -> "Confirming your payment"
        OfferStep.Pending -> "Waiting for your payment"
        OfferStep.Unconfirmed -> "Your payment isn’t confirmed yet"
    }

    fun lede(step: OfferStep, ticker: String): String = when (step) {
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable ->
            "The full research report on $ticker, built from its SEC filings."
        OfferStep.Confirming -> "This takes a few seconds. The report starts by itself."
        OfferStep.Pending -> "Google Play hasn’t received the money yet. You can leave this screen and come back once it has."
        OfferStep.Unconfirmed -> "You don’t need to pay again. Check again in a moment, or open the app later."
    }

    const val GETTING_PRICE = "Getting the price"
    const val CHECK_AGAIN = "Check again"
    const val TRY_AGAIN = "Try again"

    fun buy(price: String): String = "Buy for $price"

    const val TERMS_TITLE = "What you pay for"

    fun terms(ticker: String): List<String> = listOf(
        "You pay once, for this $ticker report. It isn’t a subscription.",
        "You can open the report again for free.",
        "If the report can’t be built, you can start it again without paying.",
        "When $ticker files new results, a report on them is a new purchase.",
        "The report belongs to your recovery code, so keep that code safe.",
        "Google Play takes the payment. Thesis never sees your card.",
        "It is research to read, not investment advice.",
    )

    fun notice(notice: OfferNotice): String = when (notice) {
        OfferNotice.Offline -> "Couldn’t reach Google Play or Thesis. Check your connection and try again."
        OfferNotice.NoGooglePlay -> "Google Play can’t offer this report on this phone right now."
        OfferNotice.PaymentFailed -> "The payment didn’t go through."
        OfferNotice.EarlierPaymentOpen -> "Google Play is still finishing an earlier payment. Try again in a few minutes."
        OfferNotice.OtherCode ->
            "This phone has a payment made with another recovery code. Restore that code under You to use it."
    }
}
