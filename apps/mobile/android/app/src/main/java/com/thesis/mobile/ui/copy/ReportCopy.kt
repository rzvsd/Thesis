package com.thesis.mobile.ui.copy

/**
 * Copy of the Deep Dive report host, the generation screen and the report's tools (WP-C; docs/app-redesign/
 * DESIGN-DIRECTION.md 5.13, 5.14, 5.24). Sentence case, no em dashes, no "!", nothing that reads as advice
 * (SPEC rule 6). Typographic apostrophes (U+2019).
 */
object ReportCopy {
    // ---- Report host (5.13)

    /** Overflow menu. */
    const val CLASSIC_VIEW = "Classic view"
    const val NEW_VIEW = "New view"
    const val EXPORT_PDF = "Save as PDF"
    const val SHARE_CARD = "Share as a picture"
    const val REPORT_FEEDBACK = "Feedback on this Deep Dive"
    const val PREPARING_PDF = "Preparing the PDF…"
    const val PREPARING_CARD = "Preparing the picture…"

    /** The dock (#48). */
    const val DOCK_NOTES = "Notes"
    const val DOCK_COMPARE = "Compare"
    const val DOCK_STRESS = Words.STRESS_TEST
    const val DOCK_CONVICTION = Words.TIMELINE

    /** The page failed: the classic view shows with this banner. */
    const val LOAD_FAILED = "The new view didn’t load."
    const val TRY_AGAIN = "Try again"
    const val NEEDS_CONNECTION = "The new view needs an internet connection."

    /** Export failures (no success message: the system dialog is the feedback). */
    const val EXPORT_FAILED = "Couldn’t prepare the file. Try again."

    /** Accessibility: the page while it loads. */
    const val PAGE_LOADING = "Loading the Deep Dive"

    // ---- Notes panel

    const val EARLIER_NOTE = "Earlier note"
    const val CARRY_FORWARD = "Copy to this note"
    const val ADD_TO_NOTE = "Add to note"

    // ---- Compare sheet

    fun compareTitle(ticker: String): String = "Compare $ticker"
    /** The back control of a Compare step (to the choice). */
    fun compareBack(ticker: String): String = "Back to Compare $ticker"
    const val WITH_OTHER_NAMES = Words.COMPARE_COMPANIES
    const val WITH_EARLIER_REPORT = Words.WHAT_CHANGED
    fun pickNamesTitle(ticker: String): String = "Compare $ticker with"
    const val PICK_NAMES_HOW = "Pick up to 4 of your companies."
    fun noOtherNames(ticker: String): String = "Follow other companies to compare them with $ticker."
    const val PICK_A_NAME = "Pick a company"
    /** The names picker with no subject : 2 to 5 of your names. */
    const val PICK_NAMES_ANY_TITLE = Words.COMPARE_COMPANIES
    const val PICK_NAMES_ANY_HOW = "Pick 2 to 5 of your companies."
    const val PICK_TWO_NAMES = "Pick two companies"
    fun compareNamesAction(count: Int): String = "Compare $count companies"
    const val EARLIER_REPORTS_TITLE = "What changed since an earlier Deep Dive"
    fun noEarlierReport(ticker: String): String =
        "There is no earlier Deep Dive on $ticker yet. After the next one you can see here what changed."
    /** An earlier Deep Dive by when it was written: "Written 23 days ago", "Written 14 Nov 2025" ([age] from Fmt.relative). */
    fun earlierReportLabel(age: String): String = "Written $age"
    /** An earlier report whose date the history did not give. */
    const val EARLIER_REPORT = "Earlier Deep Dive"

    // ---- Report feedback panel

    const val FEEDBACK_HOW = "Did this Deep Dive help you? What should we fix?"
    const val FEEDBACK_DETAILS = "Details (optional)"
    const val FEEDBACK_SEND = "Send feedback"
    /** The sent state (the view model's notice then says whether the send went through). */
    const val FEEDBACK_THANKS = "Thanks for telling us"
    const val FEEDBACK_THANKS_HOW = "The Thesis team can now see it with this Deep Dive."
    const val FEEDBACK_DONE = "Done"

    /** Feedback codes the API accepts, with their labels. */
    val feedbackOptions: List<Pair<String, String>> = listOf(
        "useful" to "Useful",
        "confusing" to "Confusing",
        "generic" to "Too generic",
        "stale" to "Out of date",
        "bug_report" to "Something’s broken",
    )

    // ---- Generation (5.14)

    fun buildingEyebrow(ticker: String): String = "Deep Dive · $ticker"
    /** The generation screen's title, by phase: honest about where the build stands. */
    const val BUILDING_TITLE = "Writing the Deep Dive"
    const val READY_TITLE = "The Deep Dive is ready"
    const val STOPPED_TITLE = "The Deep Dive stopped"
    const val BUILDING_LEDE = "From the company’s latest yearly report (10-K) and quarterly report (10-Q)."
    const val STAGE_QUEUED = "Waiting to start"
    const val STAGE_BUILDING = "Reading the company’s reports and writing"
    const val STAGE_READY = "Ready"
    /** The caption on the stage a failed build reached. */
    const val STAGE_STOPPED = "Stopped here"
    /** Shown only while the build is queued or running. No push is sent when it ends, so no promise of one. */
    const val CAN_LEAVE =
        "You can leave this screen. Thesis keeps writing, and the Deep Dive appears in History when it’s ready."
    const val CONTENTS_KICKER = "What you will get"
    const val CONTENTS_HEADLINE = "Thirteen chapters, in the same order for every company"
    /**
     * The failed build's card under the stages. The hero's [STOPPED_TITLE] is the one sentence that says it
     * failed (rubric V3); the card says what trying again does.
     */
    const val BUILD_RETRY_TITLE = "Trying again starts a new Deep Dive"

    /** The 13 chapters of every Deep Dive (docs/deep-dive/SPEC.md section 3, the chip names). */
    val chapters: List<String> = listOf(
        "Summary",
        "Business",
        "Countries",
        "Customers & suppliers",
        "Owners & people",
        "Financials",
        "Price & value",
        "Price action",
        "Forecasts",
        "Risks",
        "Events",
        "Bottom line",
        "Sources",
    )

    fun chapterRow(number: Int, name: String): String = "Chapter $number, $name"

    // ---- Export (5.24)

    const val EXPORT_BRAND = "THESIS"
    const val EXPORT_REPORT_TITLE = "Deep Dive"
    /** Never advice language in what leaves the app (5.15). */
    const val EXPORT_MEMO_TITLE = "Deep Dive, short version"
    const val EXPORT_THESIS = "The thesis"
    const val EXPORT_REASONS = "Why"
    const val EXPORT_VALUATION = "What it could be worth"
    const val EXPORT_NOTICE = "Written by Thesis from the reports the company sent to the SEC. Later news is not in it. Not financial advice."
    const val EXPORT_CARD_NOTICE = "To read, not advice"
    const val EXPORT_NO_SUMMARY = "This Deep Dive has no summary."
    /** Fact-pack reports (Deep Dive 2.0) carry no written thesis: the exports lead with the company report's figures. */
    const val EXPORT_FIGURES = "The company’s report in numbers"
    const val EXPORT_YEARS = "Year by year"
    /** "FY2026 · sales $479B · operating margin 33.0% · free cash flow $136B"; parts without a figure are left out. */
    fun figuresLine(year: String, revenue: String?, operatingMargin: String?, fcf: String?): String =
        listOfNotNull(
            year,
            revenue?.let { "sales $it" },
            operatingMargin?.let { "operating margin $it" },
            fcf?.let { "free cash flow $it" },
        ).joinToString(" · ")
    const val SHARE_PDF_TITLE = "Share the Deep Dive PDF"
    const val SHARE_MEMO_TITLE = "Share the short version"
    const val SHARE_CARD_TITLE = "Share the picture"
    const val SHARE_PULSE_TITLE = "Share ${TodayPageCopy.MARKETS} as PDF"
    fun pageOf(page: Int, pages: Int): String = "$page of $pages"
    /**
     * The short version's lines about value, in the words of the classic view:
     * "Middle guess for one share: $212.00 (careful $180.00, hopeful $240.00)", "Price back then: $198.50".
     */
    fun modelRangeLine(mid: String, low: String?, high: String?): String =
        if (low != null && high != null) "Middle guess for one share: $mid (careful $low, hopeful $high)" else "Middle guess for one share: $mid"
    fun priceAtReport(price: String): String = "Price back then: $price"
}
