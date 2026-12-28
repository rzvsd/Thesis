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

    const val DEFINITION = "Eight yes/no questions about the company’s newest yearly report, the same for every company. " +
        "The score is how many get a yes. It says how the last year went, not where the share price will go."
    const val DERIVATION = "One point for every yes. A question that the company’s numbers cannot answer is left out, so " +
        "some companies are counted out of 7 or fewer."
    const val NO_SCORE_WHY = "The score needs a yearly report that answers at least four of the eight questions. This " +
        "company has not published one yet, or gives too few numbers. The score appears by itself once they are there."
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
    fun answer(yes: Boolean, numbers: String): String = "${if (yes) YES else NO}: $numbers"
    fun yearBefore(now: String, before: String): String = "$now, was $before"
    fun againstProfit(cash: String, profit: String): String = "$cash of cash, $profit of profit"
    fun aboutTheProfit(more: Boolean, profit: String): String = "a little ${if (more) "more" else "less"} cash than the $profit of profit"
    fun littleMore(value: String): String = "a little more than the $value of the year before"
    fun littleLess(value: String): String = "a little less than the $value of the year before"
    fun sameAsBefore(value: String): String = "$value in both years"
    fun ofWhatItOwns(share: String): String = "$share of what it owns"
}
