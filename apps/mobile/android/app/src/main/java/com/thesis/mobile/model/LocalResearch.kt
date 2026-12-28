package com.thesis.mobile.model

/**
 * Client-side research data kept in the offline cache (DESIGN-DIRECTION 5.5): the notes trail, monitor
 * snapshot history and report summaries. Built from data the API already returns; no new backend.
 */

/** A note in a ticker's dated trail (newest first): on one report, or on the company ([companyNoteKey]). */
data class NoteTrailEntry(
    val reportId: String,
    val ticker: String?,
    val text: String,
    /** Server `updated_at` of the note. */
    val updatedAt: String?,
    /** For example "2025"; null when the report did not say. */
    val filingPeriod: String?,
    /** The report's verdict sentence. */
    val verdict: String?
)

/** One monitor reading of one ticker at [takenAtMs] (epoch ms), from a board refresh. */
data class SnapshotPoint(
    val ticker: String,
    val takenAtMs: Long,
    val state: String,
    val score: Double,
    val freshnessScore: Double,
    val reportId: String?
)

/**
 * The current reading against the one before a reference time ("since your last visit"). [previous] is null
 * when no reading is that old yet: rows then show the report age instead of a delta.
 */
data class SnapshotDelta(
    val ticker: String,
    val current: SnapshotPoint,
    val previous: SnapshotPoint?
) {
    val scoreChange: Double? get() = previous?.let { current.score - it.score }
    val stateChanged: Boolean get() = previous != null && !previous.state.equals(current.state, ignoreCase = true)
}

/** What Name and Compare need from a stored report, cached on every `getDeepDiveReport`. */
data class ReportSummaryView(
    val reportId: String,
    val ticker: String?,
    val companyName: String?,
    val generatedAt: String?,
    val filingPeriod: String?,
    val verdict: String?,
    val changeSummary: DeepDiveChangeSummaryView?,
    /** The last five annual rows, oldest first. */
    val annualHistory: List<FinancialHistoryRowView>,
    /** The report's value-discipline score (Compare names); null when the report has none or an older cache entry. */
    val valueDiscipline: ValueDisciplineView? = null
)

/** Number of annual rows a summary keeps. */
const val REPORT_SUMMARY_ANNUAL_ROWS = 5

fun DeepDiveReportView.toReportSummary(): ReportSummaryView = ReportSummaryView(
    reportId = reportId,
    ticker = ticker?.trim()?.uppercase()?.ifBlank { null },
    companyName = issuer?.name?.trim()?.ifBlank { null },
    generatedAt = generatedAt,
    filingPeriod = latestFilingPeriod(),
    verdict = verdictSentence(),
    changeSummary = changeSummary,
    annualHistory = financialAnalysis?.annualHistory.orEmpty()
        .sortedBy { it.fiscalYear }
        .takeLast(REPORT_SUMMARY_ANNUAL_ROWS),
    valueDiscipline = valueDiscipline
)

/** The report's one-line conclusion: the story headline, else the thesis statement. */
fun DeepDiveReportView.verdictSentence(): String? =
    storyHeader?.headline?.trim()?.ifBlank { null } ?: thesisStatement?.trim()?.ifBlank { null }

/**
 * The period the report reads, for example "2026-FY": its fact pack's latest filing (what the page shows), else the
 * latest annual period of its history. One label for Name, Research, Compare and the notes trail (D-06, D-09, T-04).
 */
fun DeepDiveReportView.latestFilingPeriod(): String? =
    factPack?.latestFiling?.period?.trim()?.ifBlank { null }
        ?: financialAnalysis?.annualHistory.orEmpty().maxByOrNull { it.fiscalYear }?.period?.trim()?.ifBlank { null }

/** The form of the filing the report reads ("10-K"): the fact pack's latest filing, else the filing read's. */
fun DeepDiveReportView.filingForm(): String? =
    factPack?.latestFiling?.form?.trim()?.ifBlank { null } ?: filingRead?.form?.trim()?.ifBlank { null }

/** The period of the filing the report reads ("2026-FY"): the fact pack's latest filing, else the filing read's. */
fun DeepDiveReportView.filingPeriod(): String? =
    factPack?.latestFiling?.period?.trim()?.ifBlank { null } ?: filingRead?.period?.trim()?.ifBlank { null }

/**
 * The newest Deep Dive of [ticker]: its monitor snapshot's report (a followed name), else [openReportId] (the report being
 * read, passed only when it is this name's) unless that is on an older period, else the newest one in [history]. So a name
 * you do not follow, opened from Search, History or Research, still has its report. Null: no report yet.
 */
fun compareNamesReportId(
    ticker: String,
    snapshots: List<ThesisMonitorSnapshotView>,
    history: List<ReportHistoryItem>,
    openReportId: String?
): String? =
    snapshots.firstOrNull { it.ticker.equals(ticker, ignoreCase = true) }?.reportId?.trim()?.ifBlank { null }
        ?: openReportId?.trim()?.ifBlank { null }?.takeIf { id -> history.none { it.reportId == id && !it.isCurrent } }
        ?: history.newestDeepDive(ticker)?.reportId

/** [current] against the latest reading at or before [sinceMs] in [history] (any order). */
fun snapshotDeltaSince(current: SnapshotPoint, history: List<SnapshotPoint>, sinceMs: Long): SnapshotDelta =
    SnapshotDelta(
        ticker = current.ticker,
        current = current,
        previous = history
            .filter { it.ticker.equals(current.ticker, ignoreCase = true) && it.takenAtMs <= sinceMs }
            .maxByOrNull { it.takenAtMs }
    )

// ---- ViewModel contract for PR-3 (DESIGN-DIRECTION 5.5): what Name, Compare and Search read from UiState.

/** Everything Name(ticker) shows, assembled from data the app already has (no new endpoint). */
data class NameDetailView(
    val ticker: String,
    val snapshot: ThesisMonitorSnapshotView?,
    /** Change since the last Names visit; null until the snapshot history has a reading. */
    val delta: SnapshotDelta?,
    val summary: ReportSummaryView?,
    val notesTrail: List<NoteTrailEntry>,
    val alerts: List<AlertLedgerItemView>,
    val reports: List<ReportHistoryItem>,
    val isLoading: Boolean = false,
    /** Key numbers and filings from the SEC, for any company; null until they load. */
    val company: CompanyFactsView? = null,
    val companyLoad: CompanyLoad = CompanyLoad.Idle,
    /** The user's company note could not be read, so whether there is one is not known: it must not be written over. */
    val companyNoteUnread: Boolean = false,
    /** The person's own checks; null until they load. After a failed refresh the last known ones stay. */
    val checks: CompanyChecksView? = null,
    val checksLoad: CompanyLoad = CompanyLoad.Idle,
    /** One share price a month; null until they load, or when there are none to show. */
    val prices: CompanyPricesView? = null,
    /** What its bosses bought and sold; null until it loads. */
    val insiders: CompanyInsidersView? = null,
    /** The warning lights and questions before a Deep Dive; null until they load, or without yearly numbers. */
    val beforeBuy: BeforeYouBuyView? = null,
    /** Their last Deep Dive on it against its newest report; null until it loads, or when nothing is newer. */
    val whatChanged: WhatChangedView? = null
)

/** The load of [NameDetailView.company]: Idle also when it is done, or when Thesis does not know the company. */
enum class CompanyLoad { Idle, Loading, Failed }

/** Two reports side by side ("then vs now" or two names). */
data class CompareReportsState(
    val reportIdA: String,
    val reportIdB: String,
    val a: DeepDiveReportView? = null,
    val b: DeepDiveReportView? = null,
    val isLoading: Boolean = true,
    val error: String? = null
)

/**
 * The columns of one Compare table ([tickers]: a [ComparePick.key] each, years only or quarters only). Every column is read
 * from what the companies gave the SEC ([companies]); only when nothing could be read there, from the yearly rows of each
 * company's newest Deep Dive ([summaries]). [errors] holds the failed loads (ticker to cause), so one never reads as
 * "No figures".
 */
data class CompareNamesState(
    val tickers: List<String>,
    val summaries: Map<String, ReportSummaryView?> = emptyMap(),
    val isLoading: Boolean = true,
    val error: String? = null,
    val errors: Map<String, String> = emptyMap(),
    /** The yearly and quarterly figures each company gave the SEC, by ticker. */
    val companies: Map<String, CompanyFactsView> = emptyMap(),
    /** The Deep Dive on exactly the company and period of a column, by the column's key. */
    val dives: Map<String, ReportSummaryView> = emptyMap(),
    /** The tickers that have a Deep Dive on any period. */
    val withDeepDive: Set<String> = emptySet()
)

/** Search across tickers (server), followed names, cached reports and note text. */
data class SearchResultsView(
    val query: String,
    val tickers: List<TickerSearchItem> = emptyList(),
    val names: List<String> = emptyList(),
    val reports: List<ReportSearchHit> = emptyList(),
    val notes: List<NoteTrailEntry> = emptyList(),
    val isSearchingServer: Boolean = false,
    /** Why the server's companies are missing, in words (no connection, a busy server); null when it answered. */
    val serverError: String? = null
) {
    val isEmpty: Boolean get() = tickers.isEmpty() && names.isEmpty() && reports.isEmpty() && notes.isEmpty()
}

data class ReportSearchHit(
    val reportId: String,
    val ticker: String?,
    val companyName: String?,
    val type: String,
    val createdAt: String
)

/** Minimum query length; shorter queries return no local hits (one letter matches half the market). */
const val SEARCH_MIN_QUERY = 1

/**
 * The client-side half of `search(query)`: followed names, report history (by ticker or cached company name)
 * and note text, case-insensitive. Newest reports first; at most [limit] hits per group.
 */
fun searchLocal(
    query: String,
    watchlist: List<String>,
    history: List<ReportHistoryItem>,
    summaries: Map<String, ReportSummaryView>,
    notes: List<NoteTrailEntry>,
    limit: Int = 20
): SearchResultsView {
    val q = query.trim()
    if (q.length < SEARCH_MIN_QUERY) return SearchResultsView(query = query)
    fun String?.hit() = this?.contains(q, ignoreCase = true) == true
    val names = watchlist.filter { it.hit() || summaries.values.any { s -> s.ticker.equals(it, true) && s.companyName.hit() } }
        .distinct().take(limit)
    val reports = history
        .filter { item -> item.ticker.hit() || summaries[item.reportId]?.companyName.hit() }
        .sortedByDescending { it.createdAt }
        .take(limit)
        .map { ReportSearchHit(it.reportId, it.ticker, summaries[it.reportId]?.companyName, it.type, it.createdAt) }
    val noteHits = notes.filter { it.text.isNotBlank() && (it.text.hit() || it.ticker.hit()) }.take(limit)
    return SearchResultsView(query = query, names = names, reports = reports, notes = noteHits)
}

/** True when data fetched at [fetchedAtMs] is younger than [maxAgeMs] at [nowMs] (tab switches skip refetch). */
fun isFresh(fetchedAtMs: Long?, nowMs: Long, maxAgeMs: Long = TAB_DATA_MAX_AGE_MS): Boolean =
    fetchedAtMs != null && fetchedAtMs > 0 && nowMs - fetchedAtMs in 0 until maxAgeMs

/** Section 5.5: a tab switch does not refetch data younger than five minutes. */
const val TAB_DATA_MAX_AGE_MS = 5 * 60 * 1000L
