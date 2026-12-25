package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep

/**
 * Copy of the offer to buy one Deep Dive (docs/rebuild/DECISIONS.md D9). The price is always Google Play's own text.
 * Sentence case, no em dashes, no "!", nothing that reads as advice.
 */
object DeepDiveOfferCopy {
    fun eyebrow(company: String): String = "Deep Dive · $company"

    /** The headline: a statement, then what makes people look further (drawn in gold italics). */
    data class Headline(val says: String, val asks: String?)

    fun headline(step: OfferStep, preview: OfferPreview?): Headline = when (step) {
        OfferStep.Confirming -> Headline("Confirming your payment", null)
        OfferStep.Pending -> Headline("Waiting for your payment", null)
        OfferStep.Unconfirmed -> Headline("Your payment isn’t confirmed yet", null)
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable -> when {
            preview == null -> Headline("Four warning lights.", "Is one of them on?")
            preview.unknown == OfferPreview.TESTS -> Headline("${preview.company},", "opened up.")
            preview.failed == 0 -> Headline("No warning lights are on.", "See why.")
            preview.failed == 1 -> Headline("One of four warning lights is on.", "Which one?")
            preview.failed == OfferPreview.TESTS -> Headline("All four warning lights are on.", "See why.")
            else -> Headline("${count(preview.failed)} of four warning lights are on.", "Which ones?")
        }
    }

    fun lede(step: OfferStep, preview: OfferPreview?): String = when (step) {
        OfferStep.Confirming -> "This takes a few seconds. The Deep Dive starts by itself."
        OfferStep.Pending -> "Google Play hasn’t received the money yet. You can leave this screen and come back once it has."
        OfferStep.Unconfirmed -> "You don’t need to pay again. Check again in a moment, or open the app later."
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable -> when (preview?.unknown ?: 0) {
            0 -> "Every Deep Dive runs the same four tests on the company’s own numbers, and shows you why."
            OfferPreview.TESTS -> "One Deep Dive, made from the company’s own reports, in plain words and charts."
            1 -> "Every Deep Dive runs the same four tests. For one of them the company gives no numbers."
            else -> "Every Deep Dive runs the same four tests. For ${count(preview!!.unknown).lowercase()} of them the company gives no numbers."
        }
    }

    /** What TalkBack says for the four lamps. */
    fun lamps(preview: OfferPreview?): String =
        if (preview == null) "Four warning lights, still dark" else "Four warning lights, ${preview.failed} on"

    const val SALES = "Sales, a year"
    const val KEPT = "Kept as profit"
    const val LOST = "Lost"
    fun ofEvery(amount: String, hundred: String): String = "$amount of every $hundred"
    fun onEvery(amount: String, hundred: String): String = "$amount on every $hundred"
    fun salesBefore(years: Int): String =
        if (years == 1) "Sales a year earlier" else "Sales ${count(years).lowercase()} years earlier"

    private fun count(n: Int): String =
        listOf("No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten").getOrElse(n) { "$n" }

    const val GETTING_PRICE = "Getting the price"
    const val CHECK_AGAIN = "Check again"
    const val TRY_AGAIN = "Try again"

    fun buy(price: String): String = "${Words.GET_DEEP_DIVE} · $price"
    const val LOADING = "Loading"
    const val PAY_ONCE = "Pay once, no subscription"

    const val TERMS_TITLE = "What you get"

    fun terms(ticker: String): List<String> = listOf(
        "You pay once, for this Deep Dive on $ticker. It isn’t a subscription.",
        "You can open it again for free.",
        "If Thesis can’t finish it, you can start it again without paying.",
        "When $ticker publishes new results, a Deep Dive on them is a new purchase.",
        "It belongs to your recovery code, so keep that code safe.",
        "Google Play takes the payment. Thesis never sees your card.",
        "It is something to read, not investment advice.",
    )

    fun notice(notice: OfferNotice): String = when (notice) {
        OfferNotice.Offline -> "Couldn’t reach Google Play or Thesis. Check your connection and try again."
        OfferNotice.NoGooglePlay -> "Google Play can’t offer this Deep Dive on this phone right now."
        OfferNotice.PaymentFailed -> "The payment didn’t go through."
        OfferNotice.EarlierPaymentOpen -> "Google Play is still finishing an earlier payment. Try again in a few minutes."
        OfferNotice.OtherCode ->
            "This phone has a payment made with another recovery code. Restore that code in Settings to use it."
    }
}
