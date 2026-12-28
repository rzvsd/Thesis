package com.thesis.mobile.ui.copy

/**
 * The ViewModel's user-facing messages (snackbars, and the text a screen shows for a result), in
 * the words of [Words] (rubric C1); no ISO dates, no internal ids or flags.
 * Living here puts them under tools/design-lint.sh's copy pass.
 *
 * A message is for something the reader needs to know or do. Success chatter ("Loaded report from history.", "War
 * Room loaded.") is not sent: the page arriving is the feedback (2.9).
 */
object AppMessages {
    // ---- This phone
    const val API_SAVED = "API base URL saved."
    const val SESSION_EXPIRED = "The companies and notes of this phone are no longer on Thesis. Starting from empty."
    const val CODE_IN_USE_NOW = "Done. This phone now uses that code."
    const val BIOMETRIC_UNAVAILABLE = "Fingerprint and face unlock are not set up on this device."
    const val NOTIFICATIONS_SAVED = "Notification settings saved."

    // ---- Notes and feedback
    const val OPEN_REPORT_FOR_NOTE = "Open a Deep Dive to write a note on it."
    const val OPEN_REPORT_FOR_FEEDBACK = "Open a Deep Dive to send feedback on it."
    const val FEEDBACK_SENT = "Thanks for the feedback."
    const val ALERT_FEEDBACK_SAVED = "Feedback on this alert saved."

    // ---- Deep Dive tools
    const val OPEN_REPORT_FOR_SCENARIO = "Open a Deep Dive to try other numbers on it."
    const val CHOOSE_SCENARIO = "Pick an event for the stress test first."
    const val SCENARIO_RUN_MISSING = "That stress test could not be found."
    const val OPEN_REPORT_FOR_OPPOSITE_CASE = "Open a Deep Dive to see the other side of it."
    const val OPPOSITE_CASE_NONE = "The other side is not written yet."
    const val OPPOSITE_CASE_OFFLINE = "The other side needs a connection."
    const val CONVICTION_OFFLINE = "The ${Words.TIMELINE} needs a connection."
    const val REPORT_OFFLINE = "You’re offline. This is the copy of the Deep Dive saved on your phone."
    const val OPEN_WAR_ROOM_FIRST = "Open a ${Words.RESULTS_DAY} page first."

    // ---- Loads
    /** A load failure with no message of its own: Companies, History, a compare column. */
    const val LOAD_FAILED = "Could not reach Thesis."

    // ---- Research
    const val ENTER_TICKER = "Enter a ticker first."
    const val DEEP_DIVE_READY = "Deep Dive ready."
    const val DEEP_DIVE_FAILED = "The Deep Dive could not be written."
    const val DEEP_DIVE_TIMED_OUT = "The Deep Dive took too long. Try again."
    fun deepDivePaid(ticker: String): String = "Your payment for the $ticker Deep Dive went through."
    const val REPORTS_NOT_LOADED = "One of the Deep Dives could not be loaded."

    // ---- Morning markets
    const val PULSE_DATE_UNREADABLE = "${TodayPageCopy.MARKETS} could not open that date."
    const val PULSE_PDF_FAILED = "The PDF of ${TodayPageCopy.MARKETS} could not be made."

    // ---- Companies
    const val NAMES_OFF = "Your companies are not available right now."
    const val EXPORT_FAILED = "The list could not be made. Try again."
    const val IMPORT_FAILED = "The import did not finish."

    // ---- Errors with no better text from the API
    const val NO_CONNECTION = "No connection. Check your network and try again."
    const val UNEXPECTED = "Something went wrong. Try again."
}
