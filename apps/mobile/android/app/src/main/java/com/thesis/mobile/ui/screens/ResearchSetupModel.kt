package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.tickerKey
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import java.time.Instant

/** A company the person can tick. [note] says why it is on the list: "Deep Dive · FY2025", "You follow it". */
@Immutable
data class CompanyOption(val ticker: String, val name: String?, val note: String)

private fun symbols(tickers: List<String>): List<String> =
    tickers.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()

/** The companies with a Deep Dive, the newest first. */
internal fun deepDiveTickers(history: List<ReportHistoryItem>): List<String> =
    symbols(history.filter { it.type == TYPE_DEEP_DIVE }.sortedByDescending { it.createdAt }.mapNotNull { it.ticker })

/**
 * What Research still shows of [history] after the person tidied up: without the companies they removed from their
 * list, and without what they last opened before they cleared "Opened recently". The rest is in All Deep Dives.
 */
internal fun recentHistory(
    history: List<ReportHistoryItem>,
    settings: ResearchSettings,
    watchlist: List<String>,
    openedAt: (ReportHistoryItem) -> Instant?,
): List<ReportHistoryItem> {
    val gone = removedCompanies(settings, watchlist)
    val cleared = Instant.ofEpochMilli(settings.recentClearedAtMs)
    return history.filter { item ->
        item.ticker?.let(::tickerKey) !in gone && (settings.recentClearedAtMs == 0L || openedAt(item)?.isAfter(cleared) == true)
    }
}

/** [last] as Continue reading may offer it, by the same two rules as [recentHistory]; a Pulse issue has no company. */
internal fun recentContinue(last: LastViewedReport?, settings: ResearchSettings, watchlist: List<String>): LastViewedReport? =
    last?.takeIf { it.timestampMs > settings.recentClearedAtMs && tickerKey(it.label) !in removedCompanies(settings, watchlist) }

/** The [tickerKey]s of the companies the person removed and does not follow now (another phone may have them back). */
private fun removedCompanies(settings: ResearchSettings, watchlist: List<String>): Set<String> =
    settings.removed.map(::tickerKey).toSet() - watchlist.map(::tickerKey).toSet()

/**
 * The Deep Dives whose companies a tool offers to pick: those of the companies in [recentHistory], and of every
 * followed one. All Deep Dives of such a company, so its row names the newest.
 */
internal fun offeredHistory(
    history: List<ReportHistoryItem>,
    settings: ResearchSettings,
    watchlist: List<String>,
    openedAt: (ReportHistoryItem) -> Instant?,
): List<ReportHistoryItem> {
    val offered = (deepDiveTickers(recentHistory(history, settings, watchlist, openedAt)) + watchlist).map(::tickerKey).toSet()
    return history.filter { it.ticker?.let(::tickerKey) in offered }
}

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
 * What the setup page of Compare opens with, ticked, when the person did not come from a company: the last
 * comparison, else the companies with a Deep Dive filled up with followed ones.
 */
internal fun compareStart(settings: ResearchSettings, history: List<ReportHistoryItem>, watchlist: List<String>): List<String> =
    settings.compareTickers.takeIf { it.size >= 2 }
        ?: (deepDiveTickers(history) + symbols(watchlist)).distinct().take(ResearchSettings.COMPARE_MAX)

/** The companies the Stress test runs on: the person's pick, else every followed name, as the server does. */
internal fun stressCompanies(settings: ResearchSettings, watchlist: List<String>): List<String> =
    settings.stressTickers.ifEmpty { symbols(watchlist) }

/** [picked] as it is stored: exactly the followed names is "all of them" (empty), so a name followed later is in too. */
internal fun stressPick(picked: List<String>, watchlist: List<String>): List<String> =
    if (picked.toSet() == symbols(watchlist).toSet()) emptyList() else picked
