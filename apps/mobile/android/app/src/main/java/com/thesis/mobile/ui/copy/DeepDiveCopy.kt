package com.thesis.mobile.ui.copy

/**
 * Copy of the classic (native) Deep Dive and the sample (docs/app-redesign/DESIGN-DIRECTION.md 5.15, 5.16).
 * Sentence case; kickers and eyebrows are set in capitals by their components. Describe, never advise (SPEC rule 6):
 * no ratings, no price goals, no "upside"; the model range is a "model range".
 */
object DeepDiveCopy {
    // ---- Chrome
    const val classicBanner = "Classic view"
    const val openNewView = "Open the new view"
    const val moreTitle = "This Deep Dive"
    const val exportPdf = "Save as PDF"
    const val shareCard = "Share as a picture"
    const val memoPdf = "Short version as PDF"
    const val reportFeedback = "Feedback on this Deep Dive"
    const val sampleBadge = "Example"
    const val sampleNote =
        "This is an example Deep Dive on Microsoft, made on 8 May 2026 from test data and a test price. The numbers are not current."

    /** The sample's company: the bundled MSFT asset carries the ticker but no issuer name. */
    const val sampleTicker = "MSFT"
    const val sampleIssuer = "Microsoft"
    const val followFirstName = "Follow your first company"
    const val closeSample = "Close the example"
    const val disclaimer = "Thesis wrote this from the reports the company sent to the SEC, the US market regulator. It is not financial advice."
    const val loadingSample = "Opening the example"
    const val openingReport = "Opening the Deep Dive"

    // ---- Hero
    const val deepDive = "Deep Dive"
    fun fromFiling(form: String, period: String): String = "$deepDive · from the ${reportInText(form)} for $period"
    fun fromPeriod(period: String): String = "$deepDive · $period"
    fun evidenceBadge(count: Int): String = sourcesCount(count)
    /** How recent the company data was when the Deep Dive was written: up to 45 days, up to 120 days, older. */
    fun freshnessState(state: String): String = when (state.trim().lowercase()) {
        "fresh" -> "New"
        "degraded" -> "Getting old"
        "stale" -> "Old"
        else -> Words.NOT_YET
    }
    fun freshnessBadge(state: String): String = "$howRecent: ${freshnessState(state).replaceFirstChar { it.lowercase() }}"
    const val howRecent = "How recent"
    const val howRecentMeans = "How new the company’s data was when this was written. Newer is better."
    /** [label] is the server's: high, medium, low or insufficient_data. */
    fun confidenceBadge(label: String): String = when (val key = label.trim().lowercase()) {
        "insufficient_data" -> "Too little data to be sure"
        else -> "How sure: ${key.replace('_', ' ')}"
    }
    const val howSureMeans = "How well the data backs this Deep Dive. High is best."
    /** One line under the hero's badges: "How sure: how well the data backs this Deep Dive. High is best." */
    fun badgeMeans(name: String, means: String): String = "$name: ${means.replaceFirstChar { it.lowercase() }}"
    const val howSure = "How sure"
    fun reportDated(date: String): String = "Written on $date"

    // ---- What the company publishes. "Yearly report (10-K)" where it is first named, the short name after that.
    /** The report's name with its form, inside a sentence: "yearly report (10-K)"; another form keeps its own name. */
    fun reportInText(form: String): String = when (form.trim().uppercase()) {
        "10-K" -> Words.YEARLY_REPORT.replaceFirstChar { it.lowercase() }
        "10-Q" -> Words.QUARTERLY_REPORT.replaceFirstChar { it.lowercase() }
        else -> "report (${form.trim()})"
    }
    /** "Yearly report", "Quarterly report"; another form keeps its own name. */
    fun reportShort(form: String): String = when (form.trim().uppercase()) {
        "10-K" -> "Yearly report"
        "10-Q" -> "Quarterly report"
        else -> form.trim()
    }

    /** The server's short labels of a figure in the app's words: "Revenue growth" is "Sales growth". */
    fun metricLabel(raw: String): String = LabelWords.fold(raw.trim()) { s, (re, to) -> s.replace(re, to) }
        .replaceFirstChar { it.uppercase() }
    private val LabelWords: List<Pair<Regex, String>> = listOf(
        Regex("\\brevenues? (?:growth )?(?:YoY|year over year|year-over-year)\\b", RegexOption.IGNORE_CASE) to "sales growth in a year",
        Regex("\\bnet margin\\b", RegexOption.IGNORE_CASE) to "profit margin",
        Regex("\\bnet income\\b", RegexOption.IGNORE_CASE) to "profit",
        Regex("\\brevenues?\\b", RegexOption.IGNORE_CASE) to "sales",
        Regex("\\bFCF\\b") to "free cash flow",
        Regex("\\b(?:YoY|year over year|year-over-year)\\b", RegexOption.IGNORE_CASE) to "in a year",
    )

    // ---- Chapter pills and kickers (pill label = kicker)
    const val chSummary = "Summary"
    const val chFindings = "Findings"
    const val chFiling = "Company report"
    const val chFinancials = "Financials"
    const val chValue = "Price and value"
    const val chRisks = "Risks"
    const val chEvidence = "Sources"
    const val chReading = "Reading notes"
    const val chDesk = "Your notes"

    // ---- Chapter titles (static fallbacks; the screen prefers a sentence generated from the data)
    const val summaryTitle = "The story in one minute"
    const val findingsTitle = "What Thesis found"
    const val filingTitle = "What changed in the company’s report"
    fun filingTitleMoved(label: String, change: String, basis: String): String = "$label $change $basis"
    /** A fiscal year in running text: "fiscal 2025". */
    fun fiscalYearWords(year: Int): String = "fiscal $year"
    /** A change in words for generated titles: "up 8.2%", "down 3.0 points" ([change] carries no sign). */
    fun movedUp(change: String): String = "up $change"
    fun movedDown(change: String): String = "down $change"
    /** The basis of a filing headline: "in fiscal 2025", "in a year", "in a quarter". */
    fun basisInPeriod(period: String): String = "in $period"
    const val basisOnYear = "in a year"
    const val basisOnQuarter = "in a quarter"
    const val financialsTitle = "Five years of the business"
    fun financialsTitleGrowth(label: String, change: String, from: String): String = "$label $change since $from"
    const val valueTitle = "What the price assumes"
    fun valueTitleRange(low: String, high: String): String = "One share could be worth $low to $high"
    const val risksTitle = "What could go wrong"
    fun risksTitleCount(n: Int): String = if (n == 1) "One warning line to watch" else "$n warning lines to watch"
    const val evidenceTitle = "Where the numbers come from"
    fun evidenceTitleCount(n: Int, sections: Int): String =
        if (sections <= 1) "$n sources back this Deep Dive" else "$n sources in $sections parts"
    const val readingTitle = "How to read the numbers"
    const val deskTitle = "What you think about it"
    const val deskLede = "Your note on this Deep Dive, the timeline of your thesis and the tools that go with it."

    // ---- Summary
    const val bigQuestion = "The big question"
    const val companyAngle = "The company angle"
    const val readerTakeaway = "In short"
    const val watchNext = "What to watch next"
    const val previousReport = "The Deep Dive before"
    const val thisReport = "This Deep Dive"
    const val memoKicker = "In more words"

    // ---- Filing chapter
    const val theGood = "The good"
    const val theBad = "The bad"
    const val changesTitle = "Every line that moved"
    // Segment labels: short enough for three segments at 360 dp ("On the quarter" was cut to "On the").
    const val basisYear = "Year ago"
    const val basisQuarter = "Last quarter"
    const val basisFiscal = "Fiscal year"
    fun vsPeriod(period: String): String = "vs $period"
    const val changeHeader = "Change"
    const val filingSource = "The company’s reports to the SEC"

    // ---- Financials chapter
    const val fiveYearSubtitleRevenue = "Sales and free cash flow, fiscal years"
    const val fiveYearSubtitleMargins = "Part of sales, in %, fiscal years"
    const val fiveYearSubtitleRevenueSelected = "Sales and free cash flow, some fiscal years"
    const val fiveYearSubtitleMarginsSelected = "Part of sales, in %, some fiscal years"
    const val marginsTitle = "Margins over the same years"
    fun marginsTitleMove(label: String, change: String, from: String): String = "$label $change since $from"
    const val incomeStatement = "Income statement"
    const val incomeAndCashFlow = "Income and cash flow statements"
    const val fiscalYear = "Fiscal year"
    const val revenue = "Sales"
    const val freeCashFlow = "Free cash flow"
    const val netIncome = "Profit"
    const val grossMargin = "Gross margin"
    const val operatingMargin = "Operating margin"
    const val trendMetrics = "Trends"
    const val qualityMetrics = "Quality"
    const val cashFlow = "Cash flow"
    const val balanceSheet = "Balance sheet"
    const val fiveYearRead = "The five years in words"
    const val omitted = "Not in this Deep Dive"
    const val deltasTitle = "What moved"
    const val now = "Now"
    const val before = "Before"
    fun basisLabel(basis: String): String = when (basis.lowercase()) {
        "yoy" -> basisOnYear
        "qoq" -> basisOnQuarter
        else -> "change"
    }

    // ---- Value chapter
    /** The range chart's caption (its subtitle); the title is generated from where the price sits. */
    const val modelRangeCaption = "What one share could be worth, from a careful to a hopeful guess"
    fun rangeTitleVsBase(pct: String, above: Boolean): String =
        "The price was $pct ${if (above) "above" else "below"} the model’s middle guess"
    const val rangeTitleAtBase = "The price was about the same as the model’s middle guess"
    const val rangeTitleBelowBear = "The price was below the careful guess"
    const val rangeTitleAboveBull = "The price was above the hopeful guess"
    const val rangeTitleInside = "The price was between the careful and the hopeful guess"
    fun rangeTitleBase(base: String): String = "The model’s middle guess is $base"
    const val priceInReport = "Price back then"
    fun modelRangeSubtitle(years: Int?, growth: String?, wacc: String?): String = listOfNotNull(
        years?.let { "It adds up the cash of $it years ahead" } ?: "It adds up the cash of the years ahead",
        growth?.let { "then growth of $it a year" },
        wacc?.let { "for a return of $it a year" },
    ).joinToString(", ")
    const val valuationSource = "Thesis model, from the company’s reports to the SEC"
    const val noPriceStored = "This Deep Dive has no share price, so the range shows none."
    const val valueLens = "Kind of company"
    /**
     * The value lens in product words, for the closed `ValueClassification` set (packages/contracts
     * financial-indicators.ts). Neutral vocabulary (SPEC 4): a price level is described ("at a high multiple"), never
     * judged. Null for a key outside the set (the caller then humanizes it, or says [valueClassOther]).
     */
    fun valueClass(key: String): String? = when (key.trim().lowercase()) {
        "classic_value" -> "Low price, healthy cash"
        "quality_value" -> "Strong profit and cash"
        "quality_growth" -> "Growing, with strong margins"
        "expensive_growth" -> "Growing, at a high price"
        "turnaround" -> "Mixed signs"
        "distressed" -> "Much debt, little cash"
        "value_trap_risk" -> "Low price, weak numbers"
        "insufficient_data" -> "Not enough data"
        else -> null
    }

    /** The value lens for a key outside the known set whose words cannot be shown as they are. */
    const val valueClassOther = "Other profile"
    fun classification(label: String, confidence: String?): String =
        if (confidence.isNullOrBlank()) label else "$label · ${confidenceBadge(confidence).replaceFirstChar { it.lowercase() }}"
    const val valueLensMeans = "The group Thesis puts the company in, from its own numbers. It is not a grade."
    const val discipline = "Value checks"
    fun disciplineMeans(max: Int): String =
        "${TodayPageCopy.countWord(max, capital = true)} yes or no questions about profit, cash, debt, margins and shares. More passes is better."
    /** A check's answer; "unavailable" is a missing number, said as one. */
    fun checkStatus(status: String): String = when (status.trim().lowercase()) {
        "pass" -> "Passes"
        "fail" -> "Does not pass"
        else -> Words.NOT_YET
    }
    fun disciplineTitle(score: Int, max: Int): String = "$score of $max checks pass"
    const val doesNotProve = "What this does not prove"
    const val valuationIndicators = "Price against the numbers"

    // ---- What-if
    const val whatIfKicker = "What if"
    const val whatIfTitle = "Change the model’s guesses"
    const val whatIfDeck = "Change the guesses and see roughly how the value moves. It is a quick estimate, not the full model. " +
        "Nothing you type changes the Deep Dive."
    const val projectionYears = "Years of cash to add up"
    const val years = "years"
    /** The DCF page's words (`DcfCopy.TERMINAL`), with this model's own number of years: it is not always ten. */
    fun terminalGrowth(years: Int?): String = when (years) {
        null -> "Growth after those years (terminal growth)"
        in 1..10 -> "Growth after year ${TodayPageCopy.countWord(years)} (terminal growth)"
        else -> "Growth after year $years (terminal growth)"
    }
    const val terminalGrowthHelper = DcfCopy.TERMINAL_HELPER
    const val discountRate = "${DcfCopy.DISCOUNT} (the discount rate)"
    const val discountRateHelper = "A riskier company needs a higher one, which lowers the value."
    const val runScenario = "Show the estimate"
    const val running = "Running"
    const val noValuation = "This Deep Dive has no model value to try your own guesses on."
    const val errYears = "Use a whole number of years from 1 to 30."
    const val errPercent = "Use a percent, for example 2.5."
    const val errWaccAboveGrowth = "The return you want has to be higher than the growth after those years."
    const val modelValue = "Value per share in the model"
    /** Under the price back then: how far your value sits from it ("Your value +3.9%"). */
    fun yourValueGap(change: String): String = "Your value $change"
    const val baseCase = "With the guesses of Thesis"
    const val yourInputs = "With your guesses"
    const val modelResultTitle = "What your guesses change"
    /** The model's name in words ("dcf_v2" is "Discounted cash flow (DCF) model"); null for a model key we do not know. */
    fun modelName(model: String): String? {
        val key = model.trim().lowercase()
        val words = when {
            key.startsWith("reverse_dcf") -> "Reverse discounted cash flow (DCF)"
            key.startsWith("dcf") -> "Discounted cash flow (DCF)"
            key.startsWith("ddm") -> "Dividend discount"
            key.startsWith("multiples") || key.startsWith("comps") -> "Price against similar companies"
            else -> return null
        }
        return "$words model"
    }
    const val leftOut = "Left out"

    // ---- Risks
    const val killSwitches = Words.WARNING_LINES
    const val warningLinesMean = "If one of these happens, look at your thesis again."
    const val checkYourself = "Check this yourself"
    const val topRisks = "Biggest risks"
    fun threshold(text: String): String = "The line: $text"

    // ---- Evidence
    const val evidenceSource = "Sources used in this Deep Dive"
    const val sourcesPerSection = "Sources in each part"
    fun mostSources(section: String): String = "$section has the most sources"
    fun sourcesCount(n: Int): String = if (n == 1) "1 source" else "$n sources"
    const val openSources = "Sources you can open"
    fun showAllSources(n: Int): String = "Show all $n"
    const val showFewer = "Show fewer"
    const val claims = "What Thesis says, and why"
    const val unsupportedClaims = "Said without a source"
    const val missingData = "Missing numbers"
    const val contradictions = "Where the sources do not agree"
    const val sectionsTitle = "The parts of this Deep Dive"
    fun supportLine(type: String, summary: String): String = "${type.replace('_', ' ').replaceFirstChar { it.uppercase() }}: $summary"
    const val coverage = "What this Deep Dive covers"
    const val covered = "Covered"
    const val missing = "Missing"
    const val readFull = "Read all of it"
    const val hideFull = "Show less"
    const val howToRead = "How to read this"
    const val reportChecks = "How solid it is"
    const val checkFreshness = howRecent
    const val checkContradictions = "Conflicts between sources"
    const val contradictionsMean = "Whether two sources say different things. None is best."
    fun contradictionState(state: String): String = when (state.trim().lowercase()) {
        "none", "none_found" -> "None found"
        "present" -> "Found"
        else -> Words.NOT_YET
    }
    const val checkValuation = "Value per share"
    const val valuationMeans = "Whether the model had all the numbers it needs. Complete is best."
    fun valuationState(state: String): String = when (state.trim().lowercase()) {
        "available" -> "Complete"
        "degraded" -> "Some numbers missing"
        else -> Words.NOT_YET
    }
    const val checkEvidence = "Sources"
    const val evidenceMeans = "How many places the numbers come from. More is better."
    const val noSectionSummary = "This part has no text."
    fun coverageState(state: String): String = when (state.lowercase()) {
        "full" -> "Complete"
        "partial" -> "Some numbers missing"
        "limited" -> "Many numbers missing"
        else -> state.replace('_', ' ').replaceFirstChar { it.uppercase() }
    }
    fun sectionStatus(status: String?): String = when (status?.lowercase()) {
        "complete" -> "Complete"
        "partial" -> "Some numbers missing"
        "failed", null, "" -> Words.NOT_YET
        else -> status.replace('_', ' ').replaceFirstChar { it.uppercase() }
    }

    // ---- Notes, quotes, tools
    const val addToNote = "Add to note"
    const val copyParagraph = "Copy paragraph"
    const val addedToNote = "Added to your note."
    const val copied = "Copied."
    const val quoteSheetTitle = "This paragraph"
    const val stressAction = Words.STRESS_TEST
    const val stressCaption = "See what a shock, such as higher interest rates, could do to this company."
    const val feedbackTitle = "Was this Deep Dive useful?"
    const val feedbackDeck = "Pick what fits. A few words more help us."
    const val feedbackDetails = "Details (optional)"
    const val send = "Send"
    const val sent = "Sent. Thank you."
    const val exportTitle = "Save or share"
    const val exportPdfCaption = "The whole Deep Dive"
    const val shareCardCaption = "One page, to send in a message"
    const val memoCaption = "The main points, as text"
    const val exportFailed = "That did not work. Try again."
    val feedbackOptions: List<Pair<String, String>> = listOf(
        "useful" to "Useful",
        "confusing" to "Confusing",
        "generic" to "Too generic",
        "stale" to "Out of date",
        "bug_report" to "Something is wrong",
    )
    /**
     * The badge on "this Deep Dive against the one before": the payload's drift status says whether there is anything to
     * compare with (available, unavailable), older reports send the state itself. Null when there is nothing to say.
     */
    fun driftState(status: String): String? = when (status.trim().lowercase()) {
        "available" -> null
        "unavailable" -> "Nothing earlier to compare with"
        else -> Words.thesisState(status)
    }

    /** Which way a number or a point moved, judged for the company: "Stronger", "Weaker"; null for a word of its own. */
    fun directionWord(raw: String): String? = when (raw.trim().lowercase()) {
        "stable", "flat", "unchanged" -> "About the same"
        "deteriorating" -> "Weaker"
        "improved", "improving", "weakened", "weakening" -> Words.thesisState(raw)
        else -> null
    }

    // ---- Conviction and coherence (sentence case)
    const val convictionKicker = "The story so far"
    const val convictionTitle = "What changed over time"
    const val convictionDeck = "What happened to the story of this company, and what speaks against it."
    const val journalTitle = Words.TIMELINE
    const val journalEmpty = "Nothing has happened to this story yet."
    const val refresh = "Refresh"
    const val oppositeTitle = "The other side"
    const val oppositeEmpty = "See what could prove this story wrong, from the same sources."
    const val oppositeBuild = "Show the other side"
    const val oppositeBuilding = "Writing the other side"
    const val decisiveFactors = "What will decide it"

    const val coherenceKicker = "Your companies together"
    const val coherenceTitle = "Do their stories fit together?"
    const val coherenceDeck = "Once a month: which stories look alike, which point in opposite directions, and which company took most of the attention."
    const val coherenceEmpty = "There is no monthly check yet."
    const val refreshCoherence = "Refresh"
    /** A period whose dates did not parse, shown as sent (the caption under a coherence card's title). */
    fun periodRange(start: String, end: String): String = "$start to $end"
    fun eventLabel(type: String): String = when (type.lowercase()) {
        "kill_switch_alert_fired" -> "Warning line crossed"
        "freshness_decay_alert_fired" -> "The Deep Dive is getting old"
        "opposite_case_generated" -> "The other side written"
        "cross_name_alert_fired" -> "Alert about several companies"
        "report_generated", "deep_dive_generated" -> "New Deep Dive"
        "note_updated" -> "Note updated"
        else -> type.replace('_', ' ').trim().lowercase().replaceFirstChar { it.uppercase() }
    }
    fun findingLabel(type: String): String = when (type.lowercase()) {
        "contradiction" -> "Opposite directions"
        "overlap" -> "Look alike"
        "mismatch" -> "Most attention"
        else -> type.replace('_', ' ').trim().lowercase().replaceFirstChar { it.uppercase() }
    }

    // ---- Failed and loading states
    const val noLongerRunning = "This Deep Dive is no longer running."
    const val sampleFailed = "The example did not open."
}
