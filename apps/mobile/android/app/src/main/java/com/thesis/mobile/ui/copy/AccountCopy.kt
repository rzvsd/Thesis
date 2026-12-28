package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/**
 * Copy of the entry screens and Settings (DESIGN-DIRECTION 5.2, 5.22): Onboarding, Setup, the recovery code and
 * Settings. Sentence case, the words of [Words], typographic apostrophes (U+2019), no advice words (SPEC section 4). Numbers and dates are formatted by the screens through `Fmt`.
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

    /** Over every sample with numbers in it: they are made up to show the page, not today's. */
    const val ONBOARDING_EXAMPLE = "Example"

    const val ONBOARDING_EXAMPLE_SCORES = "Example, with scores from 0 to 100"

    const val ONBOARDING_FOLLOW_EYEBROW = "Welcome to $BRAND"
    const val ONBOARDING_FOLLOW_TITLE = "Follow the companies you own or watch"
    const val ONBOARDING_FOLLOW_LEDE = "Today tells you their dates and results in plain sentences. You can follow up " +
        "to ${ProductCopy.watchlistLimit} companies, and there is no sign-up."
    const val ONBOARDING_FOLLOW_FRAGMENT =
        "Apple\u2019s results are out. It sold $102 billion from July to September, 8% more than a year earlier."

    const val ONBOARDING_THESIS_EYEBROW = "The idea"
    const val ONBOARDING_THESIS_TITLE = "What is a thesis?"
    const val ONBOARDING_THESIS_LEDE = Words.THESIS_EXPLAINED + " The score comes from a Deep Dive, made from the company\u2019s own reports."

    /**
     * One row of the thesis page's sample list (5.2: "two TickerRows from a fixture"). [state] is the server's word;
     * the row shows it through [Words.thesisState]. [up]: the score rose since the last Deep Dive.
     */
    data class SampleName(
        val ticker: String,
        val company: String,
        val line2: String,
        val score: String,
        val change: String,
        val state: String,
        val up: Boolean,
    )

    val ONBOARDING_THESIS_SAMPLE: List<SampleName> = listOf(
        SampleName("AAPL", "Apple", "Holds up", "72", "+4 since Tue", "intact", up = true),
        SampleName("NVDA", "Nvidia", "Holds up → Weaker", "58", "−6 since Tue", "weakened", up = false),
    )
    const val ONBOARDING_THESIS_FRAGMENT_DESCRIPTION =
        "Example: Apple, the thesis holds up, score 72 of 100. Nvidia, the thesis got weaker, score 58 of 100."

    const val ONBOARDING_TOOLS_EYEBROW = "Tools"
    const val ONBOARDING_TOOLS_TITLE = "Three tools to look closer"
    const val ONBOARDING_TOOLS_LEDE = "They help you think about a company before you decide. You find them under " +
        "${ShellCopy.RESEARCH_TAB} and on the page of each company."
    const val ONBOARDING_TOOL_COMPARE_HOW = "Put the numbers of several companies side by side."
    const val ONBOARDING_TOOL_STRESS_HOW = "See how a shock, such as a recession, could touch them."
    const val ONBOARDING_TOOL_WORTH_HOW = "Work out a value per share from your own guesses."

    const val ONBOARDING_DIVE_EYEBROW = Words.DEEP_DIVE
    const val ONBOARDING_DIVE_TITLE = "Long reports, in plain words"
    const val ONBOARDING_DIVE_LEDE = "A Deep Dive is what Thesis writes after reading a company\u2019s reports: how the " +
        "company makes money, what changed and what could go wrong. It works for ${ProductCopy.coverage}."
    const val ONBOARDING_DIVE_CHAPTER = "Business"
    const val ONBOARDING_DIVE_CHAPTER_TITLE = "How Apple makes money"
    const val ONBOARDING_DIVE_CHAPTER_LEAD = "Services earn the most on each sale."
    const val ONBOARDING_DIVE_CHAPTER_REST = "The iPhone is still half of sales, but services keep about twice as much " +
        "of every dollar as devices do."

    /** For a person with a new phone: without a way to type the code here, it says where that is. */
    const val HAVE_CODE = "I have a recovery code"
    const val HAVE_CODE_WHERE = "Do you have a recovery code from before? First open the app. Then type the code in " +
        "${Words.SETTINGS}, under “Your data on a new phone”."

    // ---- Setup: this phone gets its ID ---------------------------------------------------------------------------

    const val SETUP_WORKING = "Getting the app ready."
    const val SETUP_FAILED_TITLE = "Not ready yet"
    const val SETUP_RETRY = "Try again"

    // ---- The update page: the server says this version is too old (DECISIONS D15)
    const val UPDATE_TITLE = "Update Thesis"
    const val UPDATE_BODY = "This version of Thesis is too old to work. Get the new one from Google Play. " +
        "Your companies and notes stay as they are."
    const val UPDATE_BUTTON = "Open Google Play"
    const val SETUP_DELETED_TITLE = "Your data is deleted"
    const val SETUP_DELETED = "Your companies, notes and alerts are gone from Thesis. You can start again from empty."
    const val SETUP_START_AGAIN = "Start again"

    // ---- Recovery code (Settings) -------------------------------------------------------------------------------------

    const val SECTION_CODE = "Your data on a new phone"
    /** Over the rows: what the code is for. */
    const val CODE_WHAT = "Thesis has no accounts. Your recovery code brings your companies and notes to another phone."
    const val CODE_SHOW = "Show my recovery code"
    const val CODE_BACKED_UP = "This phone\u2019s Google backup keeps it too, if backup is on"
    const val CODE_NOT_BACKED_UP = "Not in this phone\u2019s backup. Write it down to keep your companies and notes"
    const val CODE_CARD_TITLE = "Recovery code"
    const val CODE_CARD_BODY = "Write it down and keep it safe. It brings your companies and notes back on a new phone. " +
        "Anyone who has it can read, change and delete them, and we can\u2019t send it to you again."
    /** Under the rows: what is kept on the phone only. */
    const val CODE_NOT_INCLUDED = "Some things stay on this phone and do not come with the code: your guesses and " +
        "reminders on Today, the numbers you typed in “${Words.WORTH}”, and how you set up the other tools."
    const val CODE_COPY = "Copy the code"
    const val CODE_COPIED = "Copied"
    const val CODE_USE = "Use a code from another phone"
    const val CODE_USE_SUB = "Brings the companies and notes of that phone here"
    const val CODE_USE_TITLE = "Use another code?"
    const val CODE_USE_BODY = "This phone will show the companies and notes behind the code you type. To come back to " +
        "the ones here now, you need this phone\u2019s own code, so write it down first."
    const val CODE_FIELD = "Recovery code"
    fun codeCount(typed: Int, all: Int): String = "$typed of $all characters"
    fun codeForeignSign(sign: Char): String =
        "A recovery code never has the ${if (sign.isLetter()) "letter" else "sign"} $sign. Check it again."
    const val CODE_USE_CONFIRM = "Use this code"
    const val CODE_USE_BUSY = "Checking"
    const val CODE_INCOMPLETE = "That recovery code is not complete. Check it again."

    const val API_BASE_URL = "API base URL"
    const val SAVE_API_URL = "Save URL"

    // ---- Settings (5.22) -----------------------------------------------------------------------------------

    const val YOU_TITLE = Words.SETTINGS

    const val SECTION_APPEARANCE = "Appearance"
    const val THEME = "Theme"
    val THEME_OPTIONS = listOf("Auto", "Light", "Dark")
    const val UP_DOWN = "Up and down colours"
    val UP_DOWN_OPTIONS = listOf("Classic", "Colour-blind")
    const val UP_DOWN_CLASSIC_SUB = "Green for up, red for down"
    const val UP_DOWN_COLOUR_BLIND_SUB = "Blue for up, clay for down"
    const val UP_DOWN_TOGGLE = "Colour-blind colours"
    const val REDUCE_MOTION = "Fewer animations"
    const val REDUCE_MOTION_SUB = "Pages move less. Also on when your phone turns animations off"

    const val SECTION_NOTIFICATIONS = "Notifications"
    const val NOTIFICATIONS_MASTER = "Allow notifications"
    const val NOTIFICATIONS_MASTER_SUB = "News about your companies, and a summary each week"
    const val NOTIFICATIONS_OFF_SUB = "Works only when notifications are on"
    const val SYSTEM_NOTIFICATIONS = "Notification settings of your phone"
    const val SYSTEM_NOTIFICATIONS_SUB = "Sound, badges and the lock screen"

    fun quietUntil(formatted: String): String = "Quiet until $formatted"

    const val SECTION_SECURITY = "Security"
    const val APP_LOCK = "App lock"
    const val APP_LOCK_SUB = "Asks for your fingerprint, face or screen lock after 5 minutes away"

    const val SECTION_PORTFOLIO = "Your companies"
    const val IMPORT_HOLDINGS = NamesCopy.IMPORT_CSV
    const val IMPORT_HOLDINGS_SUB = "Follow every company in a file from Excel or your bank"

    const val SECTION_NOTES = "Your notes"
    const val EXPORT_NOTES = "Export my notes"
    const val NOTES_NONE = "None yet"
    const val NOTES_NONE_SUB = "Notes you write on a company or a Deep Dive can be saved here as a text file (Markdown)"

    fun exportNotesSub(notes: Int, companies: Int): String =
        "${Fmt.count(notes, "note", "notes")} on ${Fmt.count(companies, "company", "companies")}, as a text file (Markdown)"

    const val SECTION_REVIEW = "Monthly review"
    const val REVIEW_EMPTY = "Your first monthly review is not ready yet."
    const val REVIEW_EMPTY_HOW = "It appears after a month of following companies."
    const val REVIEW_REFRESH = "Refresh"

    const val SECTION_LEGAL = "Help and legal"
    const val REPORT_PROBLEM = "Report a problem"
    const val REPORT_PROBLEM_SUB = "Tell us what went wrong or what is missing"
    const val REPORT_PROBLEM_BODY = "We read every message. Thesis has no accounts, so we can only answer if you add " +
        "your email address. Your app version and Android version are sent with it."
    const val REPORT_PROBLEM_FIELD = "Your message"
    const val REPORT_PROBLEM_SEND = "Send"
    const val REPORT_PROBLEM_BUSY = "Sending"
    const val REPORT_PROBLEM_SENT = "Sent. Thank you for telling us."
    const val REPORT_PROBLEM_MAX = 2000

    /** Shown under the field once the message is close to the limit. */
    fun reportProblemLeft(left: Int): String = "${Fmt.count(left, "character", "characters")} left"
    const val LICENCES = "Data and licences"
    const val LICENCES_SUB = "Price data, libraries and the Newsreader typeface"

    const val SECTION_DATA = "Your data"

    const val SECTION_DEVELOPER = "Developer"
    const val SHOW_OFFER = "Preview the Deep Dive offer"

    // ---- Kinds of alerts: one name each, on Alerts and in Settings

    const val FAMILY_THESIS_CHANGED = "The thesis changed"
    const val FAMILY_PRICE = "Price against the story"
    const val FAMILY_WARNING_LINE = "Warning line crossed"
    const val FAMILY_RESULTS_SOON = "Results coming up"
    const val FAMILY_THIS_MORNING = "Your companies this morning"
    const val FAMILY_RELATED = "Related companies"
    const val FAMILY_NEW_REPORT = "New report"

    /** The name of a kind of alert (the API's type key). */
    fun notificationFamily(type: String): String = when (type) {
        "earnings_preview" -> FAMILY_RESULTS_SOON
        "contrarian_alert" -> FAMILY_PRICE
        "thesis_drift" -> FAMILY_THESIS_CHANGED
        "kill_switch" -> FAMILY_WARNING_LINE
        "freshness_decay" -> "Deep Dive out of date"
        "morning_exception_briefing" -> FAMILY_THIS_MORNING
        "earnings_war_room" -> Words.RESULTS_DAY
        "filing_change" -> FAMILY_NEW_REPORT
        "cross_name_propagation" -> FAMILY_RELATED
        "weekly_digest" -> Words.YOUR_WEEK
        "market_pulse_ready" -> TodayPageCopy.MARKETS
        "macro_stress" -> Words.MARKET_PRESSURE
        else -> type.replace('_', ' ').trim().lowercase().replaceFirstChar { it.titlecase() }
    }

    /**
     * Kinds the server lists but sends to nobody today, so their switches are not shown: the first goes to the old Free
     * plan, which has no members since the app became free (`_lib/store/access.ts`), and the daily job hands the second no
     * events. Take a kind out of here when the server sends it. "earnings_preview" stays: it is sent when the page for a
     * results day could not be made (`fallback_user_ids`).
     */
    val NOT_SENT: Set<String> = setOf("market_pulse_ready", "cross_name_propagation")

    /** What the switch of a kind of alert sends, in one line; null for a kind this version does not know. */
    fun notificationFamilyHow(type: String): String? = when (type) {
        "earnings_preview" -> "The day before a company you follow shows its results"
        "contrarian_alert" -> "When the share price moves 5% or more against what your Deep Dive found"
        "kill_switch" -> "When the thesis turns Weaker or can no longer be checked"
        "freshness_decay" -> "When a Deep Dive is missing, over 45 days old, or a lot has happened since"
        "morning_exception_briefing" -> "Which of your companies needs a look today"
        "earnings_war_room" -> "When the page for a company\u2019s results day opens or changes"
        "filing_change" -> "When a company you follow publishes a report or company news, and when new results are held against your checks"
        "cross_name_propagation" -> "When news at one company may touch another one you follow"
        "weekly_digest" -> "A short summary of your companies, once a week"
        "market_pulse_ready" -> "When the market news of the morning is ready"
        else -> null
    }

    // ---- Delete my data (5.22) -----------------------------------------------------------------------------------

    const val DELETE_ACCOUNT = "Delete my data"
    const val DELETE_TITLE = "Delete your data?"
    const val DELETE_BODY = "This permanently deletes your companies, notes, alerts, Deep Dives and everything else Thesis " +
        "holds for you, and your recovery code stops working. It can’t be undone."
    const val DELETE_BOUGHT = "If you bought Deep Dives, you do not get the money back, and you can no longer bring " +
        "them back with their order numbers."
    const val DELETE_CONFIRM_WORD = "DELETE"
    const val DELETE_CONFIRM_LABEL = "Type $DELETE_CONFIRM_WORD to confirm"
    const val DELETE_CONFIRM = "Delete permanently"
    const val DELETE_CANCEL = "Cancel"
}
