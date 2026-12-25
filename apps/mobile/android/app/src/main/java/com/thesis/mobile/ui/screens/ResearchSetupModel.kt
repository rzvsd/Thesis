package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.ui.copy.ResearchSetupCopy

/** A company the person can tick. [note] says why it is on the list: "Deep Dive · FY2025", "You follow it". */
@Immutable
data class CompanyOption(val ticker: String, val name: String?, val note: String)

private fun symbols(tickers: List<String>): List<String> =
    tickers.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()

/** The companies with a Deep Dive, the newest report first. */
internal fun deepDiveTickers(history: List<ReportHistoryItem>): List<String> =
    symbols(history.filter { it.type == TYPE_DEEP_DIVE }.sortedByDescending { it.createdAt }.mapNotNull { it.ticker })

/** Companies with a Deep Dive first, then the followed ones, then what the person added by hand. */
internal fun companyOptions(
    history: List<ReportHistoryItem>,
    watchlist: List<String>,
    added: List<String>,
    companyNames: Map<String, String>,
    filingPeriods: Map<String, String>,
): List<CompanyOption> {
    val dives = deepDiveTickers(history)
    val followed = symbols(watchlist)
    return (dives + followed + symbols(added)).distinct().map { ticker ->
        CompanyOption(
            ticker = ticker,
            name = companyNames[ticker],
            note = when (ticker) {
                in dives -> {
                    val report = history.filter { it.type == TYPE_DEEP_DIVE && it.ticker.equals(ticker, ignoreCase = true) }
                        .maxByOrNull { it.createdAt }
                    ResearchSetupCopy.deepDive(report?.let { filingPeriods[it.reportId] })
                }
                in followed -> ResearchSetupCopy.YOU_FOLLOW
                else -> ResearchSetupCopy.ADDED_BY_YOU
            },
        )
    }
}

/**
 * What Compare opens with: the last comparison, else the companies with a Deep Dive filled up with followed names.
 * Fewer than two means there is nothing to compare yet, and the setup page opens instead.
 */
internal fun compareStart(settings: ResearchSettings, history: List<ReportHistoryItem>, watchlist: List<String>): List<String> =
    settings.compareTickers.takeIf { it.size >= 2 }
        ?: (deepDiveTickers(history) + symbols(watchlist)).distinct().take(ResearchSettings.COMPARE_MAX)

/** The companies Scenario Stress runs on: the person's pick, else every followed name, as the server does. */
internal fun stressCompanies(settings: ResearchSettings, watchlist: List<String>): List<String> =
    settings.stressTickers.ifEmpty { symbols(watchlist) }

/** [picked] as it is stored: exactly the followed names is "all of them" (empty), so a name followed later is in too. */
internal fun stressPick(picked: List<String>, watchlist: List<String>): List<String> =
    if (picked.toSet() == symbols(watchlist).toSet()) emptyList() else picked
