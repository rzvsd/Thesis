package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.model.ReportPeriod
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.navigation.Destination
import java.io.IOException

/**
 * Which Deep Dive: one company and one period ("2025-FY", "2026-Q2"). A null [period] asks for the newest one. It is
 * what is built, bought and opened, so two periods of one company never stand in for each other.
 */
data class DeepDiveKey(val ticker: String, val period: String? = null) {
    /** "AAPL 2025", or "AAPL". */
    val name: String get() = PeriodCopy.named(ticker, period)

    /** What a Google Play purchase carries (at most 64 characters): "AAPL|2025-FY", or "AAPL". */
    val profileId: String get() = listOfNotNull(ticker, period).joinToString("|")

    /**
     * Whether a payment for this one can be the payment for [other]: the [newest] period is bought with or without its name.
     * While its name is not known, any period can be it.
     */
    fun mayBe(other: DeepDiveKey, newest: String?): Boolean = ticker == other.ticker &&
        (period == other.period || (period == null || other.period == null) && (newest == null || (period ?: other.period) == newest))

    companion object {
        fun of(ticker: String, period: String?): DeepDiveKey = DeepDiveKey(
            ticker.trim().uppercase(),
            period?.trim()?.uppercase()?.takeIf { ReportPeriod.parse(it) != null },
        )

        /** Reads [profileId] back; null for a text that is neither form. */
        fun ofProfileId(raw: String?): DeepDiveKey? {
            val parts = raw?.trim().orEmpty().split('|')
            val key = of(parts[0], parts.getOrNull(1))
            return key.takeIf { it.ticker.isNotEmpty() && parts.size <= 2 && (parts.size == 1 || it.period != null) }
        }
    }
}

val Destination.DeepDiveRunning.dive: DeepDiveKey get() = DeepDiveKey.of(ticker, period)

/** Why the picker has no periods to show. */
enum class PeriodsProblem { Offline, SecUnavailable, UnknownCompany, Failed }

/** The periods of [ticker] for the picker: loading while both [choices] and [problem] are null. */
data class PeriodsState(
    val ticker: String,
    val choices: PeriodChoices? = null,
    val problem: PeriodsProblem? = null,
)

/** What the picker shows after [error], or after [answer]. A list already on screen stays when a newer one fails. */
fun PeriodsState.after(answer: PeriodChoices?, error: Throwable?): PeriodsState = when {
    answer != null && answer.isEmpty && answer.secUnavailable -> failed(PeriodsProblem.SecUnavailable)
    answer != null -> PeriodsState(ticker, answer)
    error is ProductApiException && error.errorCode == "ticker_not_found" -> failed(PeriodsProblem.UnknownCompany)
    error is ProductApiException && error.errorCode == "sec_unavailable" -> failed(PeriodsProblem.SecUnavailable)
    error is IOException -> failed(PeriodsProblem.Offline)
    else -> failed(PeriodsProblem.Failed)
}

private fun PeriodsState.failed(problem: PeriodsProblem): PeriodsState =
    if (choices != null) this else copy(problem = problem)
