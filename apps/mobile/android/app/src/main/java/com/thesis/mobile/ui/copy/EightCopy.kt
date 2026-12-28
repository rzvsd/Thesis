package com.thesis.mobile.ui.copy

/**
 * The company score: eight yes/no questions on the newest yearly report, the same for every company. The rules are the
 * server's own (`supabase/functions/_lib/checks/eight.ts`) in plain words. Keep them in step with that file.
 */
object EightCopy {
    const val SCORE = "Score"

    fun outOf(passed: Int, known: Int): String = "$passed of $known"

    fun score(passed: Int, known: Int): String = "$SCORE ${outOf(passed, known)}"
    const val NO_SCORE = "No score yet"
    const val NOT_YET_WHY = "too few yearly numbers"
    fun yearlyReport(year: Int): String = "yearly report $year"
    fun spoken(company: String, score: String): String = "$score for $company. How it is worked out"

    private const val NOT_A_FORECAST = "It says how the last year went, not where the share price will go."
    const val DEFINITION = "Eight yes/no questions about the company’s newest yearly report, the same for every company. " +
        "The score is how many get a yes. $NOT_A_FORECAST"

    /** The score of a bank says nothing about its debt or its cash, so it says that. */
    fun definition(kind: String?): String =
        if (kind == null) {
            DEFINITION
        } else {
            "Yes/no questions about the company’s newest yearly report. The score is how many get a yes. $NOT_A_FORECAST " +
                "${KindCopy.why(kind)} So the three questions about them are not asked."
        }
    const val DERIVATION = "One point for every yes. A question that the company’s numbers cannot answer is left out, so " +
        "some companies are counted out of 7 or fewer."
    const val NO_SCORE_WHY = "The score needs a yearly report that answers at least four of the eight questions. This " +
        "company has not published one yet, or gives too few numbers. Banks, insurers and other companies that work with " +
        "money are not asked three of them. The score appears by itself once a report answers enough."
    const val SOURCE = "Yearly report at the SEC"

    fun question(key: String): String? = when (key) {
        "profit" -> "Did it make a profit?"
        "cash_left" -> "Was cash left after all spending?"
        "cash_backs_profit" -> "Did more cash come in than the profit it reported?"
        "sales_up" -> "Did sales grow?"
        "profit_per_share_up" -> "Did profit per share grow?"
        "margin_up" -> "Does it keep more of each sale?"
        "debt_down" -> "Is debt a smaller part of what it owns?"
        "few_new_shares" -> "Are there at most 1% more shares?"
        else -> null
    }

    const val YES = "Yes"
    const val NO = "No"
    const val NO_ANSWER = "Not reported"
    fun notAsked(kind: String?): String = "Not asked of ${KindCopy.name(kind)}"
    fun answer(yes: Boolean, numbers: String): String = "${if (yes) YES else NO}: $numbers"
    fun yearBefore(now: String, before: String): String = "$now, was $before"
    fun againstProfit(cash: String, profit: String): String = "$cash of cash, $profit of profit"
    fun aboutTheProfit(more: Boolean, profit: String): String = "a little ${if (more) "more" else "less"} cash than the $profit of profit"
    fun littleMore(value: String): String = "a little more than the $value of the year before"
    fun littleLess(value: String): String = "a little less than the $value of the year before"
    fun sameAsBefore(value: String): String = "$value in both years"
    fun ofWhatItOwns(share: String): String = "$share of what it owns"
}

/** Companies whose raw material is money (DECISIONS D34): the names of `supabase/functions/_lib/sec/financial.ts`. */
object KindCopy {
    /** "a bank", inside a sentence; also for a kind this version does not know. */
    fun name(kind: String?): String = when (kind) {
        "bank" -> "a bank"
        "lender" -> "a lender"
        "broker" -> "an investment firm"
        "insurer" -> "an insurer"
        else -> "a finance company"
    }

    fun why(kind: String?): String =
        "Money is what ${name(kind)} works with, so its debt and its cash do not say how well it is doing."
}
