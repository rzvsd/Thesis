package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.format.Fmt

/**
 * What each score and each figure of the company page is, for the SourceSheet: first what it is, then which way is
 * good, then what a person can do. The rules are the server's own (`supabase/functions/_lib/evaluators/monitor.ts`
 * and `_lib/jobs/effects/monitor.ts`) in plain words. Keep them in step with those files.
 */
object ScoreCopy {

    // ---- Thesis score (snapshot `score`: the latest Deep Dive's confidence in its own story, 0 to 1 on the wire)

    const val SCORE_DEFINITION = "How well the facts in the latest Deep Dive support its story about the company, " +
        "from 0 to 100. ${Words.THESIS_SCORE_MEANS} It does not say where the share price will go, and it does not " +
        "judge the reason you wrote yourself. If it is low or it fell, open the Deep Dive and read what speaks " +
        "against the story."
    const val SCORE_DERIVATION = "The Deep Dive scores its own story. Missing facts and weak support bring the score " +
        "down. The word next to it is a separate check. Unclear: the Deep Dive is more than 14 days old, has too " +
        "little to go on, or its facts do not agree. Weaker: the facts speak against the story. Stronger: they " +
        "support it more. Holds up: none of these."

    /** Inputs of the thesis score: label to formatted value. */
    fun scoreInputs(score: String, state: String, reason: String?, report: String?, previous: String?): List<Pair<String, String>> =
        listOfNotNull(
            Words.THESIS_SCORE to score,
            "The story now" to state,
            reason?.takeIf { it.isNotBlank() }?.let { "Why" to it },
            report?.let { Words.DEEP_DIVE to it },
            previous?.let { "Your last visit" to it },
        )

    // ---- How recent (snapshot `freshness_score`, `freshness_state`)

    const val RECENT_DEFINITION = "How up to date the latest Deep Dive is, from 0 to 100. Higher means more recent. " +
        "It goes down as the Deep Dive gets older, when the company has new results, and when one of your warning " +
        "lines is crossed. If it is out of date, get a new Deep Dive once the company has published its next report."
    const val RECENT_DERIVATION = "It starts at 100. Age takes off up to 55 points, all of them after 90 days. New " +
        "events take off up to 35, all of them at 6 events. A warning line crossed in the last 14 days takes off 20. " +
        "Getting old: from 14 days or 1 new event. Out of date: after 45 days or from 3 new events. Needs a look: a " +
        "warning line was crossed in the last 14 days."

    fun recentInputs(
        score: String,
        state: String,
        reportAge: String?,
        newEvents: Int,
        warningLineCrossed: Boolean,
        reason: String?,
    ): List<Pair<String, String>> = listOfNotNull(
        "Points out of 100" to score,
        "In words" to state,
        reportAge?.let { "Age" to it },
        "New events since then" to Fmt.number(newEvents.toLong()),
        Words.WARNING_LINES to if (warningLineCrossed) "One was crossed" else "None crossed",
        reason?.takeIf { it.isNotBlank() }?.let { "Why" to it },
    )

    // ---- Alerts and results

    const val ALERTS_DEFINITION = "Alerts on this company since you last left ${Words.COMPANIES}. The count starts again each " +
        "time you leave. Alerts you muted are not counted."
    const val ALERTS_ALL_DEFINITION = "Every alert Thesis has kept for you on this company. Alerts you muted are not counted."
    const val EARNINGS_DEFINITION = "The next day the company reports its results, when one of your alerts or " +
        "${Words.RESULTS_DAY} gives a date. ${Words.RESULTS_DAY} opens in the days around it."

    // ---- Name: figures from the company's reports (5.11 item 4); the Deep Dive's yearly rows

    const val REVENUE_DEFINITION = "Everything the company sold in its year, before any costs."
    const val OPERATING_DEFINITION = "How much of every 100 dollars of sales is left after the costs of running the business. " +
        "Higher is better."
    const val OPERATING_DERIVATION = "Operating profit ÷ sales."
    const val FCF_DEFINITION = "How much of every 100 dollars of sales ends up as free cash: the cash the business " +
        "brought in, less what it spent on buildings and equipment. Higher is better."
    const val FCF_DERIVATION = "Free cash flow ÷ sales."
    const val NET_CASH_DEFINITION = "The cash and securities left if the company paid off all its debt at the end of its year. " +
        "More is safer."
    const val NET_CASH_DERIVATION = "Cash and securities − total debt."
    const val NET_DEBT_DEFINITION = "How much more the company owes than it has in cash and securities, at the end of its " +
        "year. Less is safer."
    const val NET_DEBT_DERIVATION = "Total debt − cash and securities."
    const val SHARES_DEFINITION = "How much the number of shares changed in a year. Fewer shares means each one owns a " +
        "bigger part of the company. More shares means each one owns a smaller part."
    const val SHARES_DERIVATION = "Shares this year ÷ shares last year − 1."
    const val GROWTH_DEFINITION = "How much sales changed from the year before. Above zero means the company sold more."
    const val GROWTH_DERIVATION = "Sales this year ÷ sales last year − 1."
    const val SOURCE_FORM = Words.YEARLY_REPORT

    /**
     * A source sheet's way out to the Deep Dive the figure was read from (#47), until the payload carries figure-level
     * filing links: "Open the FY2025 Deep Dive", "Open the AAPL FY2025 Deep Dive" (a compare column), "Open the Deep Dive".
     */
    fun openSourceReport(ticker: String? = null, period: String? = null): String =
        (listOf("Open the") + listOfNotNull(ticker, period) + Words.DEEP_DIVE).joinToString(" ")
}
