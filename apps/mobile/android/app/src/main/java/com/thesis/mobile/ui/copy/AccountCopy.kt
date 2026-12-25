package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/**
 * Copy of the entry screens and You (DESIGN-DIRECTION 5.2, 5.22): Onboarding, Setup, the recovery code and You. Sentence case, product vocabulary, typographic apostrophes (U+2019), no
 * advice words (SPEC section 4). Numbers and dates are formatted by the screens through `Fmt`.
 */
object AccountCopy {

    // ---- Shared ------------------------------------------------------------------------------------------------

    /**
     * A word joiner (U+2060), put after the hyphen of a filing form ("10-K", "10-Q") so a line never breaks inside
     * it. Not a non-breaking hyphen (U+2011): Newsreader has no glyph for that, so a serif title would draw it in a
     * fallback font. The joiner is invisible.
     */
    const val FORM_JOIN = "\u2060"

    /** [text] with every filing form ("10-Q", "8-K", "20-F", "S-1") kept on one line ([FORM_JOIN]); for server text. */
    fun keepFormsTogether(text: String): String = FILING_FORM.replace(text) { m ->
        "${m.groupValues[1]}-$FORM_JOIN${m.groupValues[2]}"
    }

    private val FILING_FORM = Regex("""\b(\d{1,2}|[SF])-([A-Z]|\d)\b""")

    const val BRAND = "Thesis"
    const val DISCLAIMER = "Thesis is a research tool, not financial advice."
    const val LEGAL_LEAD = "By using Thesis, you agree to the"
    const val TERMS = "Terms of Service"
    const val PRIVACY = "Privacy Policy"

    // ---- Onboarding (5.2) ----------------------------------------------------------------------------------------

    const val ONBOARDING_CONTINUE = "Continue"
    const val ONBOARDING_START = "Get started"
    const val ONBOARDING_SKIP = "Skip"

    const val ONBOARDING_DESK_EYEBROW = "Thesis"
    const val ONBOARDING_DESK_TITLE = "A private research desk"
    const val ONBOARDING_DESK_LEDE = "Company research from SEC filings, written plainly, for the names you own and watch."

    const val ONBOARDING_PULSE_EYEBROW = "Pulse"
    const val ONBOARDING_PULSE_TITLE = "Know what changed before the open"
    const val ONBOARDING_PULSE_LEDE = "Each morning: how markets closed, what moved, and what your names filed overnight."
    const val ONBOARDING_PULSE_FRAGMENT_EYEBROW = "The morning line"
    const val ONBOARDING_PULSE_FRAGMENT =
        "Stocks rose for a third day as yields eased, and two of your names filed overnight."

    const val ONBOARDING_DIVE_EYEBROW = "Deep Dive"
    const val ONBOARDING_DIVE_TITLE = "One report for every filing"
    const val ONBOARDING_DIVE_LEDE = "Every 10-${FORM_JOIN}K and 10-${FORM_JOIN}Q from ${ProductCopy.coverage}, read in chapters, with the " +
        "filing\u2019s own figures beside each finding."
    const val ONBOARDING_DIVE_CHAPTER = "Business"
    const val ONBOARDING_DIVE_CHAPTER_TITLE = "How Apple makes money"
    const val ONBOARDING_DIVE_CHAPTER_LEAD = "Services carry the margin."
    const val ONBOARDING_DIVE_CHAPTER_REST = "iPhone is still half of revenue; services earn about twice the gross " +
        "margin of hardware."

    const val ONBOARDING_NAMES_EYEBROW = "Your names"
    const val ONBOARDING_NAMES_TITLE = "Follow what you own and watch"
    const val ONBOARDING_NAMES_LEDE = "Follow up to ${ProductCopy.watchlistLimit} names, " +
        "free. Each one shows whether its thesis still holds up."
    /**
     * One row of the Names page's sample list (5.2: "two TickerRows from a fixture"). [holding]: the thesis still
     * holds (favourable state) rather than needing a look; [up]: the score change since the last report is a rise.
     */
    data class SampleName(
        val ticker: String,
        val company: String,
        val line2: String,
        val score: String,
        val change: String,
        val state: String,
        val holding: Boolean,
        val up: Boolean,
    )

    val ONBOARDING_NAMES_SAMPLE: List<SampleName> = listOf(
        SampleName("AAPL", "Apple", "Intact", "72", "+4 since Tue", "Intact", holding = true, up = true),
        SampleName("NVDA", "Nvidia", "Intact → Watch, Tue", "58", "−6 since Tue", "Watch", holding = false, up = false),
    )
    const val ONBOARDING_NAMES_FRAGMENT_DESCRIPTION =
        "Example: Apple, thesis intact, score 72. Nvidia, thesis moved from intact to watch, score 58."

    const val ONBOARDING_ADVICE_EYEBROW = "Before you start"
    const val ONBOARDING_ADVICE_TITLE = "Research, not advice"
    // No promise of "export from You" here until the shell wires You > Your notes (HANDOFF-G 5): the page must not
    // point to a row the user cannot find.
    const val ONBOARDING_ADVICE_LEDE = "Thesis explains what companies report and how it changed. Decisions stay " +
        "with you, and the notes you write are private. There is no sign-up."

    // ---- Setup: this phone gets its ID ---------------------------------------------------------------------------

    const val SETUP_WORKING = "Getting your research desk ready."
    const val SETUP_FAILED_TITLE = "Not ready yet"
    const val SETUP_RETRY = "Try again"
    const val SETUP_DELETED_TITLE = "Your data is deleted"
    const val SETUP_DELETED = "Your names, notes and alerts are gone from Thesis. You can start again from empty."
    const val SETUP_START_AGAIN = "Start again"

    // ---- Recovery code (You) -------------------------------------------------------------------------------------

    const val SECTION_CODE = "Your data on a new phone"
    const val CODE_SHOW = "Show my recovery code"
    const val CODE_BACKED_UP = "Also kept in this phone\u2019s Google backup, if backup is on"
    const val CODE_NOT_BACKED_UP = "Not in this phone\u2019s backup. Write it down to keep your names and notes"
    const val CODE_CARD_TITLE = "Recovery code"
    const val CODE_CARD_BODY = "Write it down and keep it safe. It brings your names and notes back on a new phone. " +
        "Anyone who has it can read them, and we can\u2019t send it to you again."
    const val CODE_COPY = "Copy the code"
    const val CODE_COPIED = "Copied"
    const val CODE_USE = "Use a code from another phone"
    const val CODE_USE_SUB = "Brings the names and notes of that phone here"
    const val CODE_USE_TITLE = "Use another code?"
    const val CODE_USE_BODY = "This phone will show the names and notes behind the code you type. To come back to " +
        "the ones here now, you need this phone\u2019s own code, so write it down first."
    const val CODE_FIELD = "Recovery code"
    const val CODE_USE_CONFIRM = "Use this code"
    const val CODE_USE_BUSY = "Checking"
    const val CODE_INCOMPLETE = "That recovery code is not complete. Check it again."

    const val API_BASE_URL = "API base URL"
    const val SAVE_API_URL = "Save URL"

    // ---- You / Settings (5.22) -----------------------------------------------------------------------------------

    const val YOU_TITLE = "You"

    const val SECTION_APPEARANCE = "Appearance"
    const val THEME = "Theme"
    val THEME_OPTIONS = listOf("Auto", "Light", "Dark")
    const val UP_DOWN = "Up and down colours"
    val UP_DOWN_OPTIONS = listOf("Classic", "Colour-blind")
    const val UP_DOWN_CLASSIC_SUB = "Green for up, red for down"
    const val UP_DOWN_COLOUR_BLIND_SUB = "Blue for up, clay for down"
    const val UP_DOWN_TOGGLE = "Colour-blind colours"
    const val REDUCE_MOTION = "Reduce motion"
    const val REDUCE_MOTION_SUB = "Also on when the system turns animations off"

    const val SECTION_NOTIFICATIONS = "Notifications"
    const val NOTIFICATIONS_MASTER = "Allow notifications"
    const val NOTIFICATIONS_MASTER_SUB = "Filing changes, earnings and your morning Pulse"
    const val NOTIFICATIONS_OFF_SUB = "Applies when notifications are on"
    const val SYSTEM_NOTIFICATIONS = "System notification settings"
    const val SYSTEM_NOTIFICATIONS_SUB = "Sound, badges and the lock screen"

    fun quietUntil(formatted: String): String = "Quiet until $formatted"

    const val SECTION_SECURITY = "Security"
    const val APP_LOCK = "App lock"
    const val APP_LOCK_SUB = "Asks to unlock (biometrics or screen lock) after 5 minutes away"

    const val SECTION_PORTFOLIO = "Portfolio"
    const val IMPORT_HOLDINGS = "Import holdings"
    const val IMPORT_HOLDINGS_SUB = "Follow the names in a CSV file"

    const val SECTION_NOTES = "Your notes"
    const val EXPORT_NOTES = "Export my notes"
    const val NOTES_NONE = "None yet"
    const val NOTES_NONE_SUB = "Notes you write on a report can be exported here as a Markdown file"

    fun exportNotesSub(notes: Int, names: Int): String =
        "${Fmt.count(notes, "note", "notes")} on ${Fmt.count(names, "name", "names")}, as a Markdown file"

    const val SECTION_REVIEW = "Monthly review"
    const val REVIEW_EMPTY = "Your first monthly review is not ready yet."
    const val REVIEW_EMPTY_HOW = "It appears after a month of following names."
    const val REVIEW_REFRESH = "Refresh"

    const val SECTION_LEGAL = "Help and legal"
    const val LICENCES = "Open-source licences"
    const val LICENCES_SUB = "Libraries and the Newsreader typeface"

    const val SECTION_DATA = "Your data"

    const val SECTION_DEVELOPER = "Developer"
    const val SHOW_OFFER = "Preview the Deep Dive offer"

    /** Sentence-case label of a notification family (the API's type key). */
    fun notificationFamily(type: String): String = when (type) {
        "earnings_preview" -> "Earnings preview"
        "contrarian_alert" -> "Thesis drift"
        "kill_switch" -> "Kill switch"
        "freshness_decay" -> "Report freshness"
        "morning_exception_briefing" -> "Morning briefing"
        "earnings_war_room" -> "War Room"
        "filing_change" -> "Filing changes"
        "cross_name_propagation" -> "Related names"
        "weekly_digest" -> "Weekly digest"
        "market_pulse_ready" -> "Pulse ready"
        else -> type.replace('_', ' ').trim().lowercase().replaceFirstChar { it.titlecase() }
    }

    // ---- Delete my data (5.22) -----------------------------------------------------------------------------------

    const val DELETE_ACCOUNT = "Delete my data"
    const val DELETE_TITLE = "Delete your data?"
    const val DELETE_BODY = "This permanently deletes your names, notes, alerts, reports and everything else Thesis " +
        "holds for you, and your recovery code stops working. It can’t be undone."
    const val DELETE_CONFIRM_WORD = "DELETE"
    const val DELETE_CONFIRM_LABEL = "Type $DELETE_CONFIRM_WORD to confirm"
    const val DELETE_CONFIRM = "Delete permanently"
    const val DELETE_CANCEL = "Cancel"
}
