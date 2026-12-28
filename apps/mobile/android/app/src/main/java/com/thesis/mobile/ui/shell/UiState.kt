// Package `com.thesis.mobile.ui` (not `.shell`) on purpose: `UiState` and `defaultNotificationPreferences` keep
// their names, so `NotificationDefaultsTest` and every screen import stay valid. Lives in ui/shell so design-preview
// compiles it (MainViewModel.kt is Android-only) and `ThesisShell` can take it.
package com.thesis.mobile.ui

import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.ComparePeriods
import com.thesis.mobile.model.NamePriceView
import com.thesis.mobile.model.CompareReportsState
import com.thesis.mobile.model.ConvictionInsightCardView
import com.thesis.mobile.model.ConvictionJournalEntryView
import com.thesis.mobile.model.DcfCompany
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.NotificationPreferenceView
import com.thesis.mobile.model.OppositeCaseReportView
import com.thesis.mobile.model.PulseReportView
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportNoteView
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.ScenarioResultView
import com.thesis.mobile.model.ScenarioStressRunView
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.model.SearchResultsView
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.model.UserProfileView
import com.thesis.mobile.model.WarRoomView
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.screens.AddFailure
import com.thesis.mobile.ui.screens.RemoveFailure
import com.thesis.mobile.ui.shell.AppearancePrefs
import com.thesis.mobile.ui.shell.DeepDiveKey
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.shell.RefusedNote
import com.thesis.mobile.ui.shell.RestoreTry
import com.thesis.mobile.ui.shell.WouldPayAsk
import com.thesis.mobile.ui.today.TodayMemory

/**
 * Everything the logged-in app renders. One immutable value published by `MainViewModel`; navigation state is
 * not here (the `AppNavigator` owns it: `currentTab` was deleted in PR-1).
 */
data class UiState(
    val showWelcome: Boolean = false,
    val apiBaseUrl: String = "",
    val notificationsEnabled: Boolean = true,
    val watchlistFeatureEnabled: Boolean = true,
    val notificationPreferences: List<NotificationPreferenceView> = defaultNotificationPreferences(),
    /** The server's notification preferences have arrived; until then their quiet times are unknown, not absent. */
    val notificationPreferencesLoaded: Boolean = false,
    val tokens: AuthTokens? = null,
    val message: String? = null,
    /** The snackbar action for [message]; see [activeMessageAction]. */
    val messageAction: MessageAction? = null,
    val tickers: List<TickerSearchItem> = emptyList(),
    /**
     * The query [tickers] answers (trimmed, upper case), or null before any answer. A query the server has no
     * company for is recorded with empty [tickers], so Research can say the ticker does not exist (phone test T-06).
     */
    val tickersQuery: String? = null,
    val selectedTicker: String? = null,
    val jobStatus: String? = null,
    /** A Deep Dive build is running (created or resumed); [jobStatus] has its server status. */
    val isDeepDiveRunning: Boolean = false,
    /**
     * Upper-case ticker of the Deep Dive build that is running, or that ran last ([deepDiveError] is its failure).
     * A `DeepDiveRunning` entry shows progress and a failure only when this ticker and [deepDiveBuildPeriod] are its
     * own ([deepDiveBuild]); otherwise its build is no longer running.
     */
    val deepDiveBuildTicker: String? = null,
    /** The period of that build ("2025-FY"); null when the newest was asked for. */
    val deepDiveBuildPeriod: String? = null,
    /** The years and quarters the page that asks "Which Deep Dive?" last loaded. */
    val deepDivePeriods: PeriodsState? = null,
    /** A stored report is being fetched for a `Report(id)` entry. */
    val isOpeningReport: Boolean = false,
    val deepDiveReport: DeepDiveReportView? = null,
    // True when deepDiveReport is the offline copy shown because the API could not be reached.
    val deepDiveLoadedFromCache: Boolean = false,
    val deepDiveError: String? = null,
    /** The build asked for has to be bought first: its `DeepDiveRunning` entry shows this offer. Null while sales are off. */
    val deepDiveOffer: DeepDiveOffer? = null,
    /** What that offer says about the company; kept by ticker and period, null until the server has answered. */
    val deepDiveOfferPreview: OfferPreview? = null,
    /** The last try to get an earlier purchase back; null once it is found. Kept here, so a rotation loses nothing. */
    val deepDiveRestore: RestoreTry? = null,
    /** The question about paying may still be asked on this phone: it never was, and no Deep Dive was ever for sale here. */
    val mayAskWouldPay: Boolean = false,
    /** That question, under the page it was asked on. */
    val wouldPay: WouldPayAsk? = null,
    val reportNote: ReportNoteView? = null,
    val reportNoteDraft: String = "",
    val isSavingNote: Boolean = false,
    val convictionTimeline: List<ConvictionJournalEntryView> = emptyList(),
    val convictionTimelineError: String? = null,
    val convictionInsights: List<ConvictionInsightCardView> = emptyList(),
    val convictionInsightsError: String? = null,
    val oppositeCase: OppositeCaseReportView? = null,
    val oppositeCaseError: String? = null,
    val isGeneratingOppositeCase: Boolean = false,
    val scenarioStressTemplates: List<ScenarioStressTemplateView> = emptyList(),
    val selectedScenarioStressId: String? = null,
    val scenarioStressRun: ScenarioStressRunView? = null,
    val scenarioStressTemplatesError: String? = null,
    val scenarioStressRunError: String? = null,
    val isLoadingScenarioStressTemplates: Boolean = false,
    val isRunningScenarioStress: Boolean = false,
    val scenarioResult: ScenarioResultView? = null,
    val isRunningScenario: Boolean = false,
    /** The Today page; the phone's last copy until the server answers. */
    val today: TodayView? = null,
    val isTodayRefreshing: Boolean = false,
    /** The last Today load failed ([today] may still hold an older copy). */
    val todayFailed: Boolean = false,
    /** Ids of the dates this phone reminds of. */
    val todayReminders: Set<String> = emptySet(),
    /** What this phone remembers for Today: your last visit, the sales you have seen, your guesses. */
    val todayMemory: TodayMemory = TodayMemory(),
    /** The weekly company stories; null until they are loaded, or when the server does not have them. */
    val stories: StoriesView? = null,
    /** The last load of [stories] failed. Only the stories' own page says so. */
    val storiesFailed: Boolean = false,
    /** Ids of the stories seen on this phone. */
    val storiesSeen: Set<String> = emptySet(),
    val pulseReport: PulseReportView? = null,
    val pulseLoadedFromCache: Boolean = false,
    val pulseError: String? = null,
    /**
     * Why the last Pulse refresh failed (null on success): Home's and the Pulse's cached-copy banners say "Offline"
     * only for [RefreshFailureKind.OFFLINE], since [pulseLoadedFromCache] is true after any failure.
     */
    val pulseFailureKind: RefreshFailureKind? = null,
    val isPulseRefreshing: Boolean = false,
    /** A Pulse PDF export is running (the Pulse's PDF action shows its inline arc; a second tap is ignored). */
    val isExportingPulse: Boolean = false,
    /** When the last Pulse PDF export reached the share sheet (epoch ms): a change plays 4.7's "export done". */
    val pulseExportDoneAt: Long? = null,
    val sentimentCurrent: SentimentSnapshotView? = null,
    val sentimentHistory: List<SentimentSnapshotView> = emptyList(),
    /** Market pressure over a range of more than 90 days, one score a week or a month; empty for the short ranges. */
    val sentimentLongHistory: List<SentimentSnapshotView> = emptyList(),
    val sentimentRangeDays: Int = 30,
    val sentimentError: String? = null,
    val isMacroRefreshing: Boolean = false,
    val alertLedger: List<AlertLedgerItemView> = emptyList(),
    /** The last Inbox failure, a load or an action (mute, feedback); action errors also go to the snackbar. */
    val inboxError: String? = null,
    /** The last failed alert ledger load (the list fetch only), null once a load succeeds (5.21). */
    val inboxLoadError: String? = null,
    /** Counts every reported Inbox error, so the same message twice is still a new error to the screen. */
    val inboxErrorSeq: Int = 0,
    /** The alert ledger has answered once (loaded or failed) this session: the Inbox skeleton ends. */
    val inboxLoaded: Boolean = false,
    val isInboxRefreshing: Boolean = false,
    val monitorSnapshots: List<ThesisMonitorSnapshotView> = emptyList(),
    /** Last close and day change per followed name (`/watchlist/prices`), for the Names board rows (N-03). */
    val namePrices: Map<String, NamePriceView> = emptyMap(),
    /** The score per company (`/watchlist/checks`, and each company page that was opened); none yet: still being read. */
    val companyScores: Map<String, CompanyScore> = emptyMap(),
    /** Company name per followed ticker from the ticker registry (`/watchlist/prices`), for names with no report yet. */
    val watchlistCompanies: Map<String, String> = emptyMap(),
    /** Watchlist or monitor snapshots refreshing (Names board). */
    val isBoardRefreshing: Boolean = false,
    val isWarRoomLoading: Boolean = false,
    val warRoom: WarRoomView? = null,
    val warRoomError: String? = null,
    val reportHistory: List<ReportHistoryItem> = emptyList(),
    val watchlist: List<String> = emptyList(),
    val reportHistoryLoaded: Boolean = false,
    val isHistoryLoading: Boolean = false,
    val watchlistLoaded: Boolean = false,
    /** The last failed watchlist load, null once one succeeds: Names ends its skeleton and offers Try again. */
    val watchlistLoadError: String? = null,
    /** The last failed report history load, null once one succeeds: History ends its skeleton and offers Try again. */
    val historyLoadError: String? = null,
    /** The last remove the server refused (Names brings the row back). */
    val watchlistRemoveFailure: RemoveFailure? = null,
    /** The last follow the server refused: Names puts the ticker back in its field with [AddFailure.message]. */
    val watchlistAddFailure: AddFailure? = null,
    val lastViewedReport: LastViewedReport? = null,
    /** Report id to when it was last opened on this device (epoch ms): Research's "You read ... ago" (D-09). */
    val reportOpenedAtMs: Map<String, Long> = emptyMap(),
    val biometricSupported: Boolean = false,
    val biometricLockEnabled: Boolean = false,
    val userProfile: UserProfileView? = null,
    /** This phone's recovery code (`RecoveryCode`), once the server knows it: You shows it. */
    val recoveryCode: String? = null,
    /** The code is also in the phone's own backup (Block Store), so a new phone gets it back by itself. */
    val recoveryCodeBackedUp: Boolean = false,
    /** What the Setup screen shows while this phone has no session yet. */
    val setup: SetupState = SetupState.Working,
    // ---- Preferences and "since your last visit" (client-only, SessionStore)
    val appearance: AppearancePrefs = AppearancePrefs(),
    val lastInboxVisitAtMs: Long = 0L,
    val lastNamesVisitAtMs: Long = 0L,
    // ---- Client data layer for PR-3 (5.5)
    /** Change since the last Names visit per ticker, from the snapshot history. */
    val snapshotDeltas: Map<String, SnapshotDelta> = emptyMap(),
    val nameDetail: NameDetailView? = null,
    /** Notes trail per ticker (newest first), filled by `notesTrail(ticker)`. */
    val notesTrails: Map<String, List<NoteTrailEntry>> = emptyMap(),
    /** Every non-empty note, newest first, filled by `allNotes()`. */
    val allNotes: List<NoteTrailEntry> = emptyList(),
    /** The notes that wait on this phone ([NoteKeeper]), by their key; [allNotes] and [notesTrails] show them too. */
    val unsentNotes: Map<String, String> = emptyMap(),
    /** Notes the server will never take, which stopped the change to another recovery code: they would be lost. */
    val codeLeavesNotes: List<RefusedNote> = emptyList(),
    val compareReports: CompareReportsState? = null,
    val compareNames: CompareNamesState? = null,
    /** The years and quarters a company can be compared on, by ticker; filled for the companies ticked for Compare. */
    val comparePeriods: Map<String, ComparePeriods> = emptyMap(),
    /** How the person set up the Research tools (SessionStore). */
    val researchSettings: ResearchSettings = ResearchSettings(),
    /** The company the DCF calculator last loaded. */
    val dcfCompany: DcfCompany? = null,
    /** "What happened since I bought?" of the company it was last opened on. */
    val autopsy: AutopsyPage? = null,
    val searchResults: SearchResultsView? = null,
    /** The last eight submitted searches, newest first (SessionStore). */
    val recentSearches: List<String> = emptyList(),
    /**
     * Cached report summaries by report id (company name, filing period, change summary), for the rows that name a
     * company or a filing (Names, Research, History, Search, the weekly digest).
     */
    val reportSummaries: Map<String, ReportSummaryView> = emptyMap(),
    /** Each followed name's reading now against its reading a week ago (the weekly digest's state changes). */
    val weeklyStateChanges: List<SnapshotDelta>? = null
) {
    /**
     * Upper-case ticker to company name: a report's own name first, else the ticker registry's ([watchlistCompanies]),
     * so a name followed a moment ago still shows its company (phone re-test R-4).
     */
    val companyNames: Map<String, String>
        get() = watchlistCompanies + reportSummaries.values
            .mapNotNull { s -> s.ticker?.trim()?.uppercase()?.ifBlank { null }?.let { t -> s.companyName?.trim()?.ifBlank { null }?.let { t to it } } }
            .toMap()

    /** Report id to the period its report is about ("2025-FY"): the server's word, else what the phone read in it. */
    val filingPeriods: Map<String, String>
        get() = reportSummaries.mapNotNull { (id, s) -> s.filingPeriod?.trim()?.ifBlank { null }?.let { id to it } }.toMap() +
            reportHistory.mapNotNull { item -> item.filingPeriod?.trim()?.ifBlank { null }?.let { item.reportId to it } }

    /** Nothing is on this phone yet, and that is known: the lists have loaded. */
    val isEmptyPhone: Boolean
        get() = watchlistLoaded && reportHistoryLoaded && watchlist.isEmpty() && reportHistory.isEmpty() &&
            allNotes.isEmpty() && unsentNotes.isEmpty()

    /** Report ids with a non-empty note ([allNotes]). */
    val notedReportIds: Set<String>
        get() = allNotes.filter { it.text.isNotBlank() }.map { it.reportId }.toSet()

    /** The build that is running, or that ran last. */
    val deepDiveBuild: DeepDiveKey? get() = deepDiveBuildTicker?.let { DeepDiveKey.of(it, deepDiveBuildPeriod) }

    /** Deep Dive screen spinner: a report is opening or building (replaces the old global `isLoading`). */
    val isReportBusy: Boolean get() = isOpeningReport || isDeepDiveRunning

    /**
     * The action to offer with [message]: [messageAction] only while it was published with this very message, so a
     * later message without an action never inherits one.
     */
    val activeMessageAction: MessageAction? get() = messageAction?.takeIf { it.message == message }

    /** Inbox tab dot: an alert arrived after the last Inbox visit. */
    val hasNewInboxItems: Boolean
        get() = alertLedger.any { alert -> (parseInstantMs(alert.createdAt) ?: 0L) > lastInboxVisitAtMs }
}

/** A snackbar action published together with one [message] (`UiState.messageAction`). */
sealed interface MessageAction {
    /** The message this action belongs to. */
    val message: String
    /** The snackbar button label. */
    val label: String

    /**
     * "Deep Dive ready." after the user backed out of the build (5.14 allows it), so no running entry became the
     * report: Open pushes `Report(reportId)`.
     */
    data class OpenReport(
        override val message: String,
        val reportId: String,
        val ticker: String?,
        override val label: String = "Open"
    ) : MessageAction

    /** A payment came in while its offer was not on screen: Start builds the Deep Dive on that [period]. */
    data class StartDeepDive(
        override val message: String,
        val ticker: String,
        val period: String? = null,
        override val label: String = "Start"
    ) : MessageAction

    /**
     * The phone's backup holds the code of what was here before a reinstall, and this phone started empty. [warned]: the
     * message says that something is here by now, which would stay behind.
     */
    data class UseEarlierCode(
        override val message: String = OfflineCopy.EARLIER_CODE_FOUND,
        override val label: String = OfflineCopy.EARLIER_CODE_USE,
        val warned: Boolean = false
    ) : MessageAction {
        /** What the person has to read before this is done, as the phone is not empty any more; null to do it. */
        fun warningFor(state: UiState): UseEarlierCode? =
            if (warned || state.isEmptyPhone) null
            else UseEarlierCode(OfflineCopy.EARLIER_CODE_NOT_EMPTY, OfflineCopy.EARLIER_CODE_USE_ANYWAY, warned = true)
    }
}

/** Epoch ms of an ISO-8601 instant or offset date-time; null when unreadable. */
internal fun parseInstantMs(raw: String?): Long? {
    val value = raw?.trim()?.ifBlank { null } ?: return null
    return runCatching { java.time.Instant.parse(value).toEpochMilli() }.getOrNull()
        ?: runCatching { java.time.OffsetDateTime.parse(value).toInstant().toEpochMilli() }.getOrNull()
}


internal fun defaultNotificationPreferences(): List<NotificationPreferenceView> =
    listOf(
        NotificationPreferenceView(type = "earnings_preview", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "earnings_war_room", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "filing_change", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "contrarian_alert", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "kill_switch", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "freshness_decay", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "cross_name_propagation", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "morning_exception_briefing", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "weekly_digest", enabled = true, quietUntil = null),
        NotificationPreferenceView(type = "market_pulse_ready", enabled = true, quietUntil = null)
    )
