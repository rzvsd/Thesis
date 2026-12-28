package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.PastGrowth
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.ui.format.Fmt
import kotlin.math.abs

/** Copy of the page that sets up Compare companies and the Stress test: which companies, and which numbers. */
object ResearchSetupCopy {
    const val CUSTOMIZE = "Change companies or numbers"
    /** The one sentence about how many companies fit: on the page that picks them, and wherever too few are picked. */
    const val PICK_LIMIT = "Pick 2 to ${ResearchSettings.COMPARE_MAX} companies"
    const val COMPARE_TITLE = Words.COMPARE_COMPANIES
    const val COMPARE_DECK = "$PICK_LIMIT, or one company in different years or quarters. Any US company works, with or without a Deep Dive."
    const val BY_YEAR = "By year"
    const val BY_QUARTER = "By quarter"
    /** At a large font size only the short words fit. */
    const val YEAR = "Year"
    const val QUARTER = "Quarter"
    const val STRESS_TITLE = "Companies to test"
    const val STRESS_DECK = "Pick the companies you want to test. Any US company works."

    const val COMPANIES = "Companies"
    fun picked(n: Int, max: Int): String = "${Fmt.number(n.toLong())} of ${Fmt.number(max.toLong())} picked"
    fun full(max: Int): String = "That is the most at one time ($max). Untick one to add another."
    const val ADD_COMPANY = "Add a company"
    const val ADD_COMPANY_HOW = "Type a name such as Apple or a ticker such as AAPL, then pick it from the list."
    const val ADD = "Add"

    fun deepDive(period: String?): String = ResearchCopy.deepDiveLine(period)
    const val YOU_FOLLOW = "You follow it"
    const val ADDED_BY_YOU = "Added by you"

    const val NUMBERS = "Numbers"
    fun numbersPicked(n: Int): String = "${Fmt.count(n, "number", "numbers")} in the table"
    const val USUAL_NUMBERS = "Back to the usual ones"

    /** "Compare 3 companies"; "Compare 3 years" once one company is in with more than one of them. */
    fun compare(n: Int, companies: Int = n, quarterly: Boolean = false): String = when {
        n == companies -> "Compare ${companies(n)}"
        quarterly -> "Compare ${Fmt.count(n, "quarter", "quarters")}"
        else -> "Compare ${Fmt.count(n, "year", "years")}"
    }

    const val NEWEST = "Newest"
    /** The chip on a company's row: "2025", "2025 +1". */
    fun periods(first: String, more: Int): String = if (more == 0) first else "$first +$more"
    /** The same for a screen reader: "Apple: 2025, 2024. Choose years". */
    fun periodsSpoken(company: String, periods: List<String>, quarterly: Boolean): String =
        "$company: ${periods.joinToString(", ")}. Choose ${if (quarterly) "quarters" else "years"}"
    fun periodsLoading(quarterly: Boolean): String = if (quarterly) "Loading the quarters" else "Loading the years"
    fun periodsFailed(quarterly: Boolean): String = "The ${if (quarterly) "quarters" else "years"} didn’t load."
    const val QUARTERS_UNREAD = "${PeriodCopy.SEC_TITLE}."
    fun noPeriods(quarterly: Boolean): String =
        if (quarterly) "It has no quarters to compare, only years." else "It has no full year to compare yet."
    fun use(n: Int): String = "Use ${companies(n)}"
    fun companies(n: Int): String = Fmt.count(n, "company", "companies")
    const val PICK_TWO = "$PICK_LIMIT."
    fun pickMore(quarterly: Boolean): String =
        "Pick another company, or tap ${if (quarterly) "the quarter to add another quarter" else "the year to add another year"}."
    const val PICK_ONE = "Pick at least one company."
    const val PICK_A_NUMBER = "Pick at least one number."
}

/** Copy of "What is it worth?", the DCF calculator. Plain words first: a DCF is explained where it is used, for someone who never saw one. */
object DcfCopy {
    const val TITLE = Words.WORTH
    const val TOOL_CAPTION = "Make your own guesses and see what one share could be worth"

    // ---- Choosing a company

    const val PICK_DECK = "A DCF (discounted cash flow) adds up the cash a company could make in the years ahead and turns it " +
        "into a value per share today. You set the guesses."
    const val PICK_FIELD = "Company"
    const val PICK_FIELD_HOW = "Type a ticker or a name. Any US company works."
    const val PICK_OPEN = "Open"
    const val PICK_KICKER = "Your companies"
    const val PICK_HEADLINE = "Start with one you know"
    const val OTHER_COMPANY = "Pick another company"
    const val PICK_LAST = "Your last one. Your guesses are still there."

    // ---- Result

    fun eyebrow(company: String): String = "DCF · $company"
    const val DECK = "Move the guesses and see what one share could be worth."
    const val VALUE_LABEL = "Value per share, with your guesses"
    const val VALUE_SHORT = "Value per share"
    const val BELOW_ZERO = "Below zero"
    const val BELOW_ZERO_HOW = "With these guesses the company owes more than its future cash is worth."
    fun wholeCompany(value: String): String = "$value for the whole company"

    /** [gap] is how far the price is above (+) or below (-) the value, in percent. */
    fun gapLine(gap: Double, price: String): String = when {
        abs(gap) < FLAT -> "The price of $price is about the same as this value."
        gap > 0 -> "The price of $price is ${Fmt.pct(gap, dp = 0)} above this value."
        else -> "The price of $price is ${Fmt.pct(-gap, dp = 0)} below this value."
    }

    const val TYPE_A_PRICE = "Type today’s share price below to see how far it is from this value."

    // ---- Price

    const val PRICE_KICKER = "Price"
    const val PRICE_HEADLINE = "Compare it with today’s price"
    const val PRICE_DECK = "Thesis does not show live share prices, so type the one you see at your broker."
    const val BY_SHARE = "Share price"
    const val BY_COMPANY = "Market cap"
    const val PRICE_FIELD = "Price of one share"
    const val CAP_FIELD = "Market cap"
    const val CAP_HOW = "Market cap is the price of the whole company: the share price times all shares."
    fun capLine(cap: String): String = "That makes the whole company cost $cap."
    fun priceLine(price: String): String = "That makes one share cost $price."
    const val MINUS_TEN = "${Fmt.MINUS}10%"
    const val PLUS_TEN = "+10%"

    // ---- What the price expects

    const val EXPECT_KICKER = "Behind the price"
    const val EXPECT_HEADLINE = "What does the price expect?"
    const val EXPECT_NO_PRICE = "Type a price above to see how fast the company’s cash has to grow to be worth that much."
    fun expectLabel(price: String): String = "To be worth $price a share, its cash has to change each year by"
    const val EXPECT_FOR = "for five years, then slower until year ten"
    fun pastLabel(past: PastGrowth): String =
        "${if (past.ofCash) "Its cash" else "Its sales"} in the last ${if (past.years == 1) "year" else "${past.years} years"}"
    fun yearly(rate: Double): String = "${Fmt.signedPct(rate, dp = 1)} a year"

    /** The two rates in one sentence. Sales and cash are not the same thing, so sales are named. */
    fun expectLine(expected: Double, past: PastGrowth): String {
        val what = if (past.ofCash) "it" else "its sales"
        val gap = expected - past.rate
        return when {
            abs(gap) <= SAME_GROWTH -> "The price counts on about the same growth as before."
            gap > 0 && past.rate < 0 -> "The price counts on growth getting better than it was."
            gap > 0 -> "The price counts on the company growing faster than $what did before."
            past.rate < 0 -> "The price counts on its cash shrinking faster than $what did before."
            expected < 0 -> "The price counts on its cash shrinking, although $what grew before."
            else -> "The price counts on the company growing slower than $what did before."
        }
    }
    fun priceOverReach(price: String): String = "Even with cash growing 40% a year, one share comes out below $price."
    fun priceUnderReach(price: String): String = "Even with cash shrinking 20% a year, one share comes out above $price."
    fun expectHow(discount: Double, terminal: Double): String =
        "Worked out with a return of ${Fmt.pct(discount, dp = 1)} a year and ${Fmt.pct(terminal, dp = 2)} growth after year ten. " +
            "Change them below and this changes too."

    // ---- Guesses

    const val GUESSES_KICKER = "Your guesses"
    const val GUESSES_HEADLINE = "Move these and watch the value change"
    val CASES: List<String> = listOf("Careful", "Middle", "Hopeful")
    const val RESET = "Start over"
    const val GROWTH = "Cash grows, a year"
    fun growthHelper(own: Double?): String =
        if (own == null) {
            "For the next five years; it then slows down until year ten."
        } else {
            "For the next five years; it then slows down until year ten. Its own past: ${Fmt.pct(own, dp = 1)}."
        }
    const val DISCOUNT = "Return you want, a year"
    const val DISCOUNT_HELPER = "The discount rate. A riskier company needs a higher one, which lowers the value."
    const val TERMINAL = "Growth after year ten"
    const val TERMINAL_HELPER = "For good, so keep it near the growth of the economy, about 2% to 3%."
    const val SHARES = "Number of shares"

    /** [change] is the change in percent the person set. Buying shares back costs cash the sum does not take off. */
    fun sharesHelper(count: String, change: Double): String = when {
        change < 0 -> "$count shares. Fewer shares make each one worth more. What it costs to buy them back is not taken off."
        change > 0 -> "$count shares. New shares make each one worth less. The cash they bring in is not added."
        else -> "$count shares. Fewer shares make each one worth more, new shares make each one worth less."
    }
    const val SAME = "Same"

    // ---- Starting numbers

    const val START_KICKER = "Starting numbers"
    fun startHeadline(period: String?): String =
        if (period == null) "Type what you know about the company" else "From its yearly reports, up to $period"
    const val START_CASH = "Cash it makes in a year"
    const val START_CASH_WHAT = "Free cash flow: what is left after bills and investments."
    const val START_CASH_HOW = "$START_CASH_WHAT The average of the last three years."
    const val START_CASH_TYPED = "$START_CASH_WHAT You typed this one."
    const val START_SHARES = "Number of shares today"
    const val START_BANK = "Cash it holds"
    const val START_DEBT = "Debt"
    const val NO_DEBT = "We did not find a debt figure in its report, so it counts as zero. Type your own if you know better."

    /** "Debt, in billions", "Price of one share, in EUR". */
    fun inUnit(label: String, unit: String): String = "$label, in $unit"
    const val BILLIONS = "billions"
    const val MILLIONS = "millions"
    const val NOT_A_NUMBER = "Type a number, such as 12.5."
    const val ABOVE_ZERO = "This has to be above zero."
    const val ZERO_OR_MORE = "This has to be zero or more."

    const val NO_START_TITLE = "This company needs one number from you"
    fun noStart(company: String, hasCash: Boolean): String =
        if (hasCash) {
            "The sum starts from three years in a row with cash left over, and $company does not have them. " +
                "Type the cash you think it makes in a normal year."
        } else {
            "We did not find the figures for the free cash flow of $company. Type the cash you think it makes in a normal year."
        }
    fun useProfit(amount: String): String = "Use its profit, $amount"
    const val NO_SHARES = "The number of shares is missing. Type it below."

    // ---- Parts

    const val CHART_TITLE = "Cash by year, with your guesses"
    fun chartSubtitle(currency: String): String = "Free cash flow, $currency, years 1 to 10 from today"
    const val CHART_SERIES = "Free cash flow"
    const val CHART_SOURCE = "Your guesses, starting from the company’s yearly reports"
    fun yearLabel(year: Int): String = "Y$year"
    const val PARTS_KICKER = "How it adds up"
    const val PARTS_HEADLINE = "Where the value comes from"
    const val PART_FIRST = "Cash of the next ten years"
    const val PART_LATER = "Cash after year ten"
    const val PART_NET_CASH = "Cash minus debt today"
    const val PART_TOTAL = "The whole company"
    const val PART_SHARES = "Shares"
    const val PART_PER_SHARE = "Per share"
    const val TODAYS_MONEY = "In today’s money"
    fun mostlyLater(pct: Double): String = "${Fmt.pct(pct, dp = 0)} of it comes after year ten, the part nobody can know."

    const val NOTE = "This is your own sum with your own guesses. It is not a forecast and not advice. " +
        "It does not suit banks and insurers, and it says little about companies that do not make cash yet."

    const val LOAD_SUBJECT = "the company’s yearly figures"
    const val NO_FIGURES = "The SEC has no yearly figures for this company yet. You can still type your own numbers."

    private const val FLAT = 0.5
    /** Two growth rates this close, in points, are said to be the same. */
    private const val SAME_GROWTH = 1.0
}

/** Copy of the person's own mix of Market pressure: what counts, and how much. */
object MacroWeightCopy {
    const val TITLE = "What counts, and how much"
    const val HOW = "Move a number to 0 to leave it out, or up to make it count more. The score and the chart on this page follow."
    fun yoursLine(official: String): String = "Your own mix. The usual score is $official."
    const val OFF = "Off"
    const val NORMAL = "As usual"
    fun times(weight: Double): String = when (weight) {
        0.0 -> OFF
        1.0 -> NORMAL
        else -> Fmt.multiple(weight, dp = if (weight % 1.0 == 0.0) 0 else 1)
    }
    fun share(pct: Double, pressure: String?): String =
        listOfNotNull("${Fmt.pct(pct, dp = 0)} of the score", pressure).joinToString(" · ")
    const val LEFT_OUT = "Not in your score"
    const val DERIVATION = "Each official number gets 25 points for low pressure, 55 for normal or 85 for high, by " +
        "limits that do not change. The score is their average in your own mix. Numbers you turned off and missing ones are left out."
    const val EMPTY = "None of the numbers you kept is available right now."
    const val KEEP_ONE = "One number has to stay on."
    const val RESET = "Back to usual"
    const val DONE = "Done"
    fun scoreLine(score: String): String = "Your score: $score"
}

/** Copy of the part of the Stress test that changes the event and the companies. */
object StressTuneCopy {
    const val COMPANIES = "Companies in this test"
    const val CHANGE = "Tap to choose others."
    /** Under [COMPANIES]: who is tested, and that it can be changed. */
    fun companiesCaption(tickers: List<String>): String = "${companiesLine(tickers)}. $CHANGE"
    fun companiesLine(tickers: List<String>): String = when {
        tickers.isEmpty() -> "None yet"
        tickers.size <= LISTED -> tickers.joinToString(", ")
        else -> "${tickers.take(LISTED).joinToString(", ")} and ${tickers.size - LISTED} more"
    }
    const val RESET = "Back to the usual size"
    const val CHANGED_SINCE_RUN = "You changed the test after this result. Start it again to see the new one."
    /** The result on screen is of other companies than the ones now chosen. */
    fun otherCompanies(tested: List<String>): String =
        "This result is for ${companiesLine(tested)}. Start the test again for the companies you chose now."
    private const val LISTED = 5
}
