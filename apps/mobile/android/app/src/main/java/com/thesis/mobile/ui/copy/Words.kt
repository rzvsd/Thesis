package com.thesis.mobile.ui.copy

/**
 * The app's word list (docs/app-redesign/WORDS.md): one word for one thing, on every screen. A copy file that needs
 * one of these takes it from here. `tools/design-lint.sh` (copy-old-word) fails when an old word comes back.
 *
 * The rule behind most of it: a report is what a company publishes, a Deep Dive is what Thesis writes about it.
 */
object Words {
    // ---- Places
    const val COMPANIES = "Companies"
    const val ALERTS = "Alerts"
    const val SETTINGS = "Settings"

    // ---- Things
    const val DEEP_DIVE = "Deep Dive"
    const val STRESS_TEST = "Stress test"
    const val MARKET_PRESSURE = "Market pressure"
    const val YOUR_WEEK = "Your week"
    const val RESULTS_DAY = "Results day"
    const val WORTH = "What is it worth? (DCF)"
    const val COMPARE_COMPANIES = "Compare companies"
    const val WHAT_CHANGED = "What changed"
    const val THESIS_SCORE = "Thesis score"
    const val WARNING_LINES = "Warning lines"
    const val TIMELINE = "Timeline"
    const val YEARLY_REPORT = "Yearly report (10-K)"
    const val QUARTERLY_REPORT = "Quarterly report (10-Q)"

    // ---- Buttons
    const val GET_DEEP_DIVE = "Get a Deep Dive"
    const val OPEN_DEEP_DIVE = "Open the Deep Dive"

    // ---- What a thesis is
    /** The welcome pages. Thesis checks the lines a person sets, never the text they write. */
    const val THESIS_EXPLAINED =
        "A thesis is the reason to own a company. You set the numbers it depends on, and Thesis checks them against new results."
    /** The box on the company page where a person writes their own. */
    const val THESIS_WRITE =
        "Your thesis is your reason to own a company. Write it here in your own words. Thesis does not check this text: " +
            "it checks the numbers you set under “Your checks”."
    const val WHY_THIS_COMPANY = "Why this company?"

    /** Which way the thesis score is good, in the words that stand under it. */
    const val THESIS_SCORE_MEANS = "Higher means the company’s numbers support the story better."

    /** The states of a thesis, whatever spelling the server sends; null when it sends none. */
    fun thesisState(raw: String?): String? {
        val key = raw?.trim()?.lowercase()?.replace(' ', '_')?.replace('-', '_')?.ifBlank { null } ?: return null
        return when (key) {
            "intact" -> "Holds up"
            "improved", "improving", "strengthening" -> "Stronger"
            "weakened", "weakening", "drifting", "drift" -> "Weaker"
            "watch" -> "Needs a look"
            "unresolved" -> "Unclear"
            "at_risk" -> "At risk"
            "broken" -> "Broken"
            else -> key.replace('_', ' ').replaceFirstChar { it.uppercase() }
        }
    }

    /** What a thesis state means, one line; null for a state without one. */
    fun thesisStateMeans(raw: String?): String? = when (thesisState(raw)) {
        "Holds up" -> "The latest numbers still support the story."
        "Stronger" -> "The latest numbers support the story better than before."
        "Weaker" -> "The latest numbers support the story less than before."
        "Unclear" -> "The Deep Dive is more than 14 days old, has too little to go on, or its facts do not agree."
        else -> null
    }

    // ---- Market pressure levels
    const val PRESSURE_LOW = "Low"
    const val PRESSURE_NORMAL = "Normal"
    const val PRESSURE_HIGH = "High"

    // ---- A missing number is said in one of three ways
    /** The company does not publish it. */
    const val NOT_REPORTED = "Not reported"
    /** The number has no meaning here, such as growth from zero. */
    const val DOES_NOT_APPLY = "Does not apply"
    /** Thesis does not have it (yet). */
    const val NOT_YET = "Not available yet"
}
