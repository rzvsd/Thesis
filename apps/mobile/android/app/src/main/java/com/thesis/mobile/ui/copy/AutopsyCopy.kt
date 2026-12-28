package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt
import kotlin.math.abs

/** Words of "What happened since I bought?" (Investment Autopsy). The sentences about the company come from the server. */
object AutopsyCopy {
    const val TITLE = "What happened since I bought?"
    const val BAR = "Since you bought"
    const val DO_HOW = "Was it the business or the price? And what could you know on that day?"

    // ---- Form

    const val FORM_DECK = "Tell Thesis when you bought. It reads the company’s reports as they were on that day and " +
        "shows what changed since, and what nobody could know yet."
    const val ADD_TITLE = "Another purchase"
    const val ADD_DECK = "Each day gets its own page, because the company and its price were different on each of them."
    const val DAY = "Day"
    const val MONTH = "Month"
    const val YEAR = "Year"
    const val WHEN = "The day you bought"
    const val WHEN_HOW = "About right is fine. For example 2, 1 and 2025 for 2 January 2025."
    const val PAID = "Price you paid for one share"
    fun paidHow(hasPrice: Boolean): String =
        if (hasPrice) "You can leave this empty. Thesis then takes the price of that month." else
            "Thesis has no price for that day. Type yours to see what moved it."
    const val NOW = "Price today"
    fun nowHow(hasPrices: Boolean): String =
        if (hasPrices) "You can leave this empty. Our newest price is 2 to 5 weeks old." else
            "Your bank or broker shows it."
    const val REASON = "Why you bought it"
    const val REASON_HOW = "In your own words, for you only. You can leave this empty."
    const val SAVE = "Look back"
    const val CANCEL = "Cancel"
    const val PRIVATE = "Only you see this. You can delete it at any time."
    const val BAD_DAY = "This day does not exist."
    const val TAKEN = "You already saved a purchase on this day."
    const val FUTURE = "This day has not come yet."
    const val TOO_EARLY = "Thesis can look back to 2010 at most."
    const val BAD_PRICE = "Type a price like 75.67, or leave it empty."
    /** For "1.250": [whole] "1250" and [decimal] "1.25" are the two ways to write it clearly. */
    fun unclearPrice(whole: String, decimal: String): String {
        val cents = decimal.toBigDecimal().stripTrailingZeros().let { if (it.scale() < 2) it.setScale(2) else it }
        return "Did you mean \$${Fmt.number(whole.toLong())} or \$${cents.toPlainString()}? Write $whole or $decimal."
    }
    fun tooLong(max: Int): String = "This can have $max characters at most."
    const val DELETE = "Delete this purchase"
    const val DELETE_TITLE = "Delete this purchase?"
    const val DELETE_TEXT = "The day, the price and your reason are deleted. The company stays."
    const val DELETE_YES = "Delete"
    const val KEEP = "Keep it"

    // ---- Cover

    fun eyebrow(company: String, day: String): String = "$company · bought $day"
    fun prices(from: String, to: String, toDay: String): String = "$from then, $to on $toDay"
    const val BOUGHT = "You bought"
    /** A price nobody typed is the one of that month, so it is "about". */
    fun boughtAt(price: String, typed: Boolean): String = if (typed) "$BOUGHT, $price" else "$BOUGHT, about $price"
    const val SIGN_MARK = "A warning sign came"
    fun chart(company: String, from: String, typed: Boolean, day: String, to: String, toDay: String): String =
        "$company, share price. You bought at ${if (typed) "" else "about "}$from on $day. On $toDay it was $to."

    // ---- The short version

    const val SHORT = "In short"
    const val BY_AI = "Written by AI from the numbers on this page. Every number in it was checked."
    const val WRITING = "A short summary is being written"

    // ---- What moved the price

    const val PRICE_KICKER = "What moved the price"
    fun paidBar(typed: Boolean): String = if (typed) "You paid" else "Price when you bought"
    const val NOW_BAR = "Newest price"
    const val TAG_BAR = "The price tag"
    fun businessBar(bySales: Boolean): String = if (bySales) "The business (sales per share)" else "The business (profit per share)"
    fun priceHeadline(business: String, businessDown: Boolean, tag: String, tagDown: Boolean): String =
        "The business ${took(businessDown)} $business, the price tag ${took(tagDown)} $tag"
    private fun took(down: Boolean): String = if (down) "took" else "added"
    fun tagMeaning(bySales: Boolean): String =
        "The price tag is what people pay for each \$1 of yearly ${if (bySales) "sales" else "profit"}. It moves with hopes and " +
            "fears, also when the business stays the same."

    // ---- Then and now

    const val NUMBERS_KICKER = "The business, then and now"
    fun numbersHeadline(better: Int, worse: Int): String = when {
        better == 0 && worse == 0 -> "The numbers are about the same"
        better == 0 -> "${numbers(worse)} got worse, none got better"
        worse == 0 -> "${numbers(better)} got better, none got worse"
        else -> "${numbers(worse)} got worse, $better got better"
    }
    private fun numbers(n: Int): String = if (n == 1) "1 number" else "$n numbers"
    fun numbersDeck(then: String, now: String): String =
        "Twelve months each. Then: the report of $then. Now: the report of $now."
    const val BETTER = "Better"
    const val WORSE = "Worse"
    fun change(text: String): String = text.replace('-', '−')

    // ---- Warning signs

    const val SIGNS_KICKER = "Warning signs"
    fun signsHeadline(on: Int, known: Int): String = when {
        known == 0 -> "Nothing could be read on the day you bought"
        on == 0 -> "None of $known was on when you bought"
        on == known -> "All $known were on when you bought"
        else -> "$on of $known ${if (on == 1) "was" else "were"} on when you bought"
    }
    fun signsDeck(came: Int): String = when (came) {
        0 -> "Only what the reports said by that day counts. Nothing from later."
        1 -> "Only what the reports said by that day counts. One came later, and nobody could read it on your day."
        else -> "Only what the reports said by that day counts. $came came later, and nobody could read them on your day."
    }
    const val WERE_ON = "On when you bought"
    const val CAME = "Came later"
    const val STAYED_OFF = "Not on"
    const val THEN = "Then"
    const val NOW_WORD = "Now"
    fun cameWith(day: String): String = "First in the report of $day"
    const val OFF_AGAIN = "Off again"
    const val STILL_ON = "Still on"

    // ---- After the purchase

    const val AFTER_KICKER = "After you bought"
    fun afterHeadline(reports: Int): String = when (reports) {
        0 -> "No new report yet"
        1 -> "One new report read"
        else -> "$reports new reports read"
    }
    const val AFTER_DECK = "What you could not know yet on your day."
    const val NOTHING_CAME = "No warning sign and no big news since."
    fun signCame(title: String): String = "Warning sign: ${title.replaceFirstChar { it.lowercase() }}"
    fun times(n: Int): String = "$n times, this is the newest"
    const val READ = "Read it at the SEC"

    // ---- Reason and question

    fun yourReason(day: String?): String = if (day == null) "Your reason" else "Your reason, written $day"
    const val LATE_REASON = "Written after you bought. Memory changes once we know how it went."
    const val ADD_REASON = "Add why you bought"
    const val QUESTION = "A question for next time"

    // ---- End

    const val LIMITS = "What this page cannot say"
    const val ADD = "Add another purchase"
    const val ADD_SHORT = "Add"
    const val CHANGE = "Change day, price or reason"
    const val NOT_ADVICE = "This page looks back. It does not say what to do next."
    const val SOURCE = "Source: reports and share prices from the SEC"
    const val LOAD_SUBJECT = "this page"
    const val SEC_DOWN_TITLE = "The SEC does not answer just now"
    const val SEC_DOWN = "Your purchase is saved. Try again in a few minutes."
    const val STALE = "Could not look for newer reports just now. This is what we had."
    const val DELETED = "Purchase deleted"

    /** "$30.35", without a sign. */
    fun amount(value: Double, format: (Double) -> String): String = format(abs(value))
}
