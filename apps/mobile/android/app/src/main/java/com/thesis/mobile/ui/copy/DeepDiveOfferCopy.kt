package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.WouldPayAnswer

/**
 * Copy of the offer to buy one Deep Dive (docs/rebuild/DECISIONS.md D9). The price is always Google Play's own text.
 * Sentence case, no em dashes, no "!", nothing that reads as advice.
 */
object DeepDiveOfferCopy {
    fun eyebrow(company: String, period: String? = null): String = "Deep Dive · ${PeriodCopy.named(company, period)}"

    /** The headline: a statement, then what makes people look further (drawn in gold italics). */
    data class Headline(val says: String, val asks: String?)

    fun headline(step: OfferStep, preview: OfferPreview?): Headline = when (step) {
        OfferStep.Confirming -> Headline("Confirming your payment", null)
        OfferStep.Pending -> Headline("Waiting for your payment", null)
        OfferStep.Unconfirmed -> Headline("Your payment isn’t confirmed yet", null)
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable -> when {
            preview == null -> Headline("Four warning lights.", "Is one of them on?")
            preview.unknown == OfferPreview.TESTS -> Headline("${preview.company},", "opened up.")
            preview.failed == 0 -> Headline(NONE_ON, "See why.")
            else -> lightsOn(preview.failed)
        }
    }

    /** Of the four, not of everything that can go wrong. */
    const val NONE_ON = "None of the four warning lights is on."

    /** How many lights are on, one or more; never which. */
    fun lightsOn(failed: Int): Headline = when (failed) {
        1 -> Headline("One of four warning lights is on.", "Which one?")
        OfferPreview.TESTS -> Headline("All four warning lights are on.", "See why.")
        else -> Headline("${count(failed)} of four warning lights are on.", "Which ones?")
    }

    fun lede(step: OfferStep, preview: OfferPreview?): String = when (step) {
        OfferStep.Confirming -> "This takes a few seconds. The Deep Dive starts by itself."
        OfferStep.Pending -> "Google Play hasn’t received the money yet. You can leave this screen and come back once it has."
        OfferStep.Unconfirmed -> "You don’t need to pay again. Check again in a moment, or open the app later."
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable -> when (preview?.unknown ?: 0) {
            0 -> "Every Deep Dive runs the same four tests on the company’s own numbers, and shows you why. ${BeforeBuyCopy.LOOK_AT}"
            OfferPreview.TESTS -> "One Deep Dive, made from the company’s own reports, in plain words and charts."
            1 -> "Every Deep Dive runs the same four tests. ${BeforeBuyCopy.LOOK_AT} One of them can’t be done with what this company reports."
            else -> "Every Deep Dive runs the same four tests. ${BeforeBuyCopy.LOOK_AT} ${count(preview!!.unknown)} of them can’t be done with what this company reports."
        }
    }

    /** Said before the payment, never after it. */
    const val NO_VALUE =
        "This one has no estimate of what a share is worth: our cash-flow model can’t work with these numbers."
    fun noValue(step: OfferStep, preview: OfferPreview?): String? = when (step) {
        OfferStep.Confirming, OfferStep.Pending, OfferStep.Unconfirmed -> null
        OfferStep.Loading, OfferStep.ForSale, OfferStep.Paying, OfferStep.Unavailable ->
            NO_VALUE.takeIf { preview?.hasValueEstimate == false }
    }

    /** What TalkBack says for the four lamps. */
    fun lamps(failed: Int?, unknown: Int): String = when {
        failed == null -> "Four warning lights, still dark"
        unknown == 0 -> "Four warning lights, $failed on"
        else -> "Four warning lights, $failed on, $unknown without an answer"
    }

    const val SALES = "Sales, a year"
    fun sales(fiscalYear: Int?): String = if (fiscalYear == null) SALES else "Sales in $fiscalYear"
    const val KEPT = "Kept as profit"
    const val LOST = "Lost"
    fun ofEvery(amount: String, hundred: String): String = "$amount of every $hundred"
    fun onEvery(amount: String, hundred: String): String = "$amount on every $hundred"
    fun salesBefore(years: Int): String =
        if (years == 1) "Sales a year earlier" else "Sales ${count(years).lowercase()} years earlier"

    internal fun count(n: Int): String =
        listOf("No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten").getOrElse(n) { "$n" }

    const val GETTING_PRICE = "Getting the price"
    const val CHECK_AGAIN = "Check again"
    const val TRY_AGAIN = "Try again"

    fun buy(price: String, isUpdate: Boolean = false): String =
        if (isUpdate) WhatChangedCopy.update(price) else "${Words.GET_DEEP_DIVE} · $price"
    const val LOADING = "Loading"
    const val PAY_ONCE = "Pay once, no subscription"
    fun payOnce(period: String?): String =
        if (period == null) PAY_ONCE else "Pay once for ${PeriodCopy.name(period)}, no subscription"

    const val TERMS_TITLE = "What you get"

    /** One payment opens one period of one company (D21); without a [period] that is the newest one. */
    fun terms(company: String, period: String? = null): List<String> = listOf(
        "You pay once, for this Deep Dive on ${PeriodCopy.named(company, period)}. It isn’t a subscription.",
        "You can open it again for free.",
        "If Thesis can’t finish it, you can start it again without paying.",
        if (period == null) {
            "It is about the newest report. When $company publishes new results, a Deep Dive on them is a new purchase."
        } else {
            "It opens ${PeriodCopy.name(period)} only. Every other year or quarter of $company is a purchase of its own."
        },
        "It belongs to your recovery code, so keep that code safe.",
        "Google Play takes the payment. Thesis never sees your card.",
        "It is something to read, not investment advice.",
    )

    // ---- "Already bought it?": the way back to a purchase without its recovery code
    const val RESTORE = "Already bought it?"
    const val RESTORE_BODY = "Write the order number from Google’s receipt email. It starts with GPA."
    const val RESTORE_FIELD = "Order number"
    const val RESTORE_SEND = "Use this order"
    const val RESTORE_BUSY = "Checking"
    private const val RESTORE_NOT_FOUND =
        "There is no Deep Dive on this company with that order number. Compare it with the receipt, and try again. " +
            "If the number is right, the payment never reached Thesis, and ${OfflineCopy.MONEY_BACK}"

    /** The server's answer to a restore, in words; [status] is null when it could not be reached. */
    fun restoreFailed(status: Int?, code: String?): String = when {
        status == null -> AppMessages.NO_CONNECTION
        status == 429 -> "That was too many tries. Wait a while, then try again."
        code == "purchase_not_found" -> RESTORE_NOT_FOUND
        code == "validation_failed" -> "That is not a Google order number. It looks like GPA.1234-5678-9012-34567."
        code == "purchase_moved_too_often" -> "This order was moved to another phone too often, so it can’t be moved again. " +
            "Write to us with Report a problem in ${Words.SETTINGS}."
        code == "deep_dive_running" -> "Your own Deep Dive on this company is still being made. Try again when it is ready."
        code == "sales_closed" -> "Orders can’t be looked up right now. Try again later."
        else -> AppMessages.UNEXPECTED
    }

    // ---- The one question about paying, while Deep Dives are free
    const val WOULD_YOU_PAY = "Would you pay €9.99 for a Deep Dive like this?"
    fun wouldPay(answer: WouldPayAnswer): String = answer.name
    const val THANK_YOU = "Thank you"
    const val CLOSE_QUESTION = "Close this question"

    fun notice(notice: OfferNotice): String = when (notice) {
        OfferNotice.Offline -> "Couldn’t reach Google Play or Thesis. Check your connection and try again."
        OfferNotice.NoGooglePlay -> "Google Play can’t offer this Deep Dive on this phone right now."
        OfferNotice.PaymentFailed -> "The payment didn’t go through."
        OfferNotice.EarlierPaymentOpen -> "Google Play is still finishing an earlier payment. Try again in a few minutes."
        OfferNotice.OtherCode ->
            "This phone has a payment made with another recovery code. Restore that code in Settings to use it. " +
                "If you don’t have that code, ${OfflineCopy.MONEY_BACK}"
        OfferNotice.SecondPayment -> OfflineCopy.SECOND_PAYMENT
    }
}
