package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.EightCheckView
import com.thesis.mobile.model.EightChecksView
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.copy.EightCopy
import com.thesis.mobile.ui.format.Fmt

/** "Score 6 of 8", or [EightCopy.NO_SCORE] for a company with too few yearly numbers. */
internal fun scoreLabel(score: CompanyScore): String = when (score) {
    is CompanyScore.Known -> EightCopy.score(score.checks.passed, score.checks.known)
    CompanyScore.TooFewNumbers -> EightCopy.NO_SCORE
}

/** "6 of 8" for a one-line row; null for a company without a score. */
internal fun scoreFigure(score: CompanyScore): String? =
    (score as? CompanyScore.Known)?.checks?.let { EightCopy.outOf(it.passed, it.known) }

/** The part of the questions answered with yes, 0 to 1: what the list sorts by. */
internal fun CompanyScore.share(): Double? =
    (this as? CompanyScore.Known)?.checks?.let { it.passed.toDouble() / it.known }

/** What the small "i" opens: each question with its answer and the numbers behind it. */
internal fun scoreSource(score: CompanyScore): SourceInfo = when (score) {
    CompanyScore.TooFewNumbers -> SourceInfo(metric = EightCopy.NO_SCORE, definition = EightCopy.NO_SCORE_WHY)
    is CompanyScore.Known -> SourceInfo(
        metric = scoreLabel(score),
        definition = EightCopy.definition(score.checks.kind),
        form = EightCopy.SOURCE,
        period = score.checks.fiscalYear.toString(),
        derivation = EightCopy.DERIVATION,
        inputs = score.checks.checks.mapNotNull { check ->
            EightCopy.question(check.key)?.let { it to answerOf(check, score.checks) }
        },
    )
}

private fun answerOf(check: EightCheckView, all: EightChecksView): String {
    val passed = check.passed
    val value = check.value
    if (!check.asked) return EightCopy.notAsked(all.kind)
    if (passed == null || value == null) return EightCopy.NO_ANSWER
    val number = numberOf(check, value, all.currency)
    val now = if (check.key == "debt_down") EightCopy.ofWhatItOwns(number) else number
    val before = check.before?.let { numberOf(check, it, all.currency) }
    return EightCopy.answer(
        passed,
        when {
            before == null -> now
            check.key == "cash_backs_profit" ->
                if (now == before && value != check.before) EightCopy.aboutTheProfit(passed, before) else EightCopy.againstProfit(now, before)
            value == check.before -> EightCopy.sameAsBefore(now)
            // The two read the same once rounded: "$8.24B, $8.24B the year before" would not explain the answer.
            number == before -> if (value > check.before) EightCopy.littleMore(before) else EightCopy.littleLess(before)
            else -> EightCopy.yearBefore(now, before)
        },
    )
}

private fun numberOf(check: EightCheckView, value: Double, currency: String): String = when (check.unit) {
    "percent" -> Fmt.pct(value, 1)
    "shares" -> Fmt.money(value, currency).removePrefix(Fmt.currencyPrefix(currency))
    else -> Fmt.money(value, currency)
}
