package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/** Words for what waits on this phone: notes the server does not have yet, pages that could not load, second payments. */
object OfflineCopy {
    // ---- Notes
    const val NOTE_NOT_SAVED = "Not saved"
    const val NOTE_TRY_AGAIN = "Try again"
    const val NOTE_KEPT = "Your note is kept on this phone. It is saved by itself when there is a connection."
    const val NOTE_BOTH_KEPT = "This note was also changed on another phone. It now has the words of both."
    const val NOTE_NEWER = "This note was changed on another phone. You now see the newer text."
    const val NOTE_UNREAD = "Your note on this Deep Dive could not be loaded. What you write now is added to it."
    /** Stands between a person's own text and the one from their other phone. */
    const val NOTE_FROM_OTHER_PHONE = "From your other phone:"
    const val NOTE_MAX = 10_000
    /** From this length on the counter shows the limit. */
    const val NOTE_NEAR_MAX = 9_500
    val NOTE_TOO_LONG = "Too long. ${Fmt.number(NOTE_MAX.toLong())} characters at most."
    val NOTE_NO_ROOM = "That does not fit. A note holds ${Fmt.number(NOTE_MAX.toLong())} characters at most."
    fun noteCount(length: Int): String = "${Fmt.number(length.toLong())} of ${Fmt.number(NOTE_MAX.toLong())} characters"

    fun codeNotesWaiting(companies: String): String =
        "A note on this phone is not saved yet: $companies. Open it and tap Try again first. With another code it would be lost."

    /** A note that can never be saved stops the change to another code until the person has seen its text. */
    fun codeNotesRefused(count: Int): String =
        if (count == 1) "This note can’t be saved. With another code it is gone, so copy it first if you want to keep it."
        else "These notes can’t be saved. With another code they are gone, so copy them first if you want to keep them."
    const val CODE_USE_ANYWAY = "Use the code anyway"
    const val NOTE_COPY = "Copy"
    const val NOTE_COPIED = "Copied"
    const val NOTE_PAGE_GONE = "The page it was on is no longer here."

    // ---- Lists and search
    const val DIVES_NOT_LOADED = "Couldn’t load your Deep Dives."
    const val DIVES_NOT_LOADED_HOW = "They are safe. Check your connection, then open this page again."
    const val SEARCH_NOT_DONE = "Couldn’t search all companies."

    // ---- The recovery code
    const val EARLIER_CODE_FOUND = "We found your earlier companies and notes in this phone’s backup."
    const val EARLIER_CODE_USE = "Use them"
    const val EARLIER_CODE_NOT_EMPTY = "There are companies or notes on this phone by now. They stay behind if you go back to the " +
        "earlier ones. To see them again you need this phone’s own code from ${Words.SETTINGS}, so write it down first."
    const val EARLIER_CODE_USE_ANYWAY = "Use anyway"

    // ---- First open
    fun setupTriesAgain(why: String): String = "$why Thesis tries again by itself."

    // ---- Payments
    const val MONEY_BACK = "Google gives the money back in about three days."
    const val SECOND_PAYMENT = "Thesis did not take a payment made on this phone: you already have that Deep Dive, or it can’t be " +
        "made now. $MONEY_BACK Until then, Google Play may refuse a new payment."
}
