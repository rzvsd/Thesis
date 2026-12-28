package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.HoldingsImportResultView
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.MessageAction
import com.thesis.mobile.ui.navigation.ShellTab
import com.thesis.mobile.ui.today.TodayGuess
import java.time.LocalDate

/**
 * Every user intent the logged-in shell can raise. `MainViewModel` implements it (it owns the navigator, so an
 * intent both moves the stack and loads the data); design-preview passes `object : ShellActions {}`.
 *
 * Every member has a no-op default so fixtures stay one line. Names do not reuse the ViewModel's older
 * functions (several have default arguments, which an override cannot keep).
 */
interface ShellActions {

    // ---- Navigation

    /** Bottom bar tap: see [AppNavigator.selectTab]; refreshes the tab's data when it is older than 5 minutes. */
    fun onSelectTab(tab: ShellTab) {}

    /** System or toolbar back. False at Today's root (the system then closes the app). */
    fun onBack(): Boolean = false

    fun onOpenYou() {}
    fun onOpenSearch() {}
    fun onCloseModal() {}

    /** An Inbox row, the morning briefing or a notification card: [com.thesis.mobile.ui.navigation.DeepLinkRouter.routeAlert]. */
    fun onOpenAlert(alert: AlertLedgerItemView) {}

    /** Pushes `Report(reportId)` and loads it. */
    fun onOpenReport(reportId: String, ticker: String? = null) {}

    /** A `Report(id)` entry is on screen but the ViewModel holds another report (after recreate or a pop). */
    fun onEnsureReport(reportId: String) {}

    /** Every "Get a Deep Dive": pushes `DeepDivePick(ticker)`, which asks for the year or the quarter. */
    fun onRunDeepDive(ticker: String) {}

    /** A `DeepDivePick(ticker)` entry is on screen but `UiState.deepDivePeriods` holds another company, or nothing. */
    fun onEnsurePeriods(ticker: String) {}

    /** Loads the years and quarters of [ticker] again. */
    fun onRetryPeriods(ticker: String) {}

    /**
     * Starts [dive] without asking for a period: its `DeepDiveRunning` entry takes the place of the picker, and becomes
     * `Report(id)` when it is ready. One build runs at a time: while one runs, this shows that build's entry instead
     * (and says so for another company or period).
     */
    fun onStartDeepDive(dive: DeepDiveKey) {}

    /**
     * Run again from a `DeepDiveRunning` entry whose build failed, on the same period: the entry is replaced by a new
     * running entry (no second copy on the stack) and the build starts, unless another build is running
     * ([onStartDeepDive]).
     */
    fun onRetryDeepDive(dive: DeepDiveKey) {}

    /** The offer of [dive] again: its price, and any payment still waiting to be confirmed. */
    fun onRefreshDeepDiveOffer(dive: DeepDiveKey) {}

    /**
     * On the offer of [dive]: finds a Deep Dive of that company by the order number of Google's receipt, then opens it,
     * or starts it as after a payment when it was never made. `UiState.deepDiveRestore` says how it goes.
     */
    fun onRestorePurchase(dive: DeepDiveKey, order: String) {}

    /**
     * The report of [entryId] was read to its end, or well into it before its page went ([left]): the place for the one
     * question about paying. A page also goes when the phone is rotated.
     */
    fun onReportRead(entryId: String, report: DeepDiveReportView, left: Boolean) {}

    /** The answer to that question; null when it was closed. */
    fun onAnswerWouldPay(answer: WouldPayAnswer?) {}

    /** Research tab root with [ticker] in the field (no build). */
    fun onOpenResearchFor(ticker: String) {}

    fun onOpenHistory() {}

    /** A History row: a Deep Dive opens as a report, a Pulse as `Pulse(date)`. */
    fun onOpenHistoryItem(item: ReportHistoryItem) {}

    /**
     * Pushes `Pulse(date)`; a past date loads that issue and the latest is restored when the entry leaves the stacks
     * (back, a tab reselect, a link or alert route, a jump to a tab root).
     */
    fun onOpenPulse(date: String?) {}

    /** Pushes the latest `Pulse` opened at [chapter] (a `ChapterKind` name: Home's chapter rows and tape). */
    fun onOpenPulseAt(chapter: String) { onOpenPulse(null) }

    /**
     * A `Pulse(date)` entry is on screen (null = the latest issue). Loads its issue when the shared Pulse was last
     * asked for another day or for the latest (after process death, a Today refresh while a dated entry sat in
     * another tab's stack, or an undated entry shown after a past day was opened from Research).
     */
    fun onEnsurePulse(date: String?) {}

    /** Pull to refresh on a `Pulse(date)` entry: that day's issue again (never the latest, which is another day). */
    fun onReloadPulse(date: String) {}

    fun onOpenMacroStress() {}
    fun onOpenWeeklyDigest(date: String?) {}
    fun onOpenWarRoom(warRoomId: String) {}

    /** A `WarRoom(id)` entry is on screen but another War Room (or none) is loaded. */
    fun onEnsureWarRoom(warRoomId: String) {}

    /** Pushes the stress test: on one company ([ticker], from its page), else on the companies the person picked. */
    fun onOpenScenarioStress(ticker: String? = null) {}

    /**
     * A `ScenarioStress` entry is on screen (restored after process death, or revisited): loads the templates when
     * none are held and, for an entry opened on a run, that run when another one (or none) is held.
     */
    fun onEnsureScenarioStress(runId: String?, scenarioId: String?) {}
    fun onOpenName(ticker: String) {}

    /**
     * Pushes `Name(ticker, pagerScope, anchor)` and loads it (snapshot, report summary, notes trail). [pagerScope] is
     * the board order the Name pager walks; [anchor] is `Destination.Name.ANCHOR_*` or null.
     */
    fun onOpenNameIn(ticker: String, pagerScope: String?, anchor: String?) { onOpenName(ticker) }

    /** A thesis drift alert: Name at "Since the last Deep Dive" (5.21.5). */
    fun onOpenNameAtChanges(ticker: String) {
        onOpenNameIn(ticker, null, com.thesis.mobile.ui.navigation.Destination.Name.ANCHOR_CHANGES)
    }

    /** The Name pager: the top `Name` entry is replaced by [ticker]'s, in the same [pagerScope] (4.5, no new entry). */
    fun onPageName(ticker: String, pagerScope: String?) {}

    /** A `Name(ticker)` entry is on screen but `UiState.nameDetail` holds another ticker (restore, pager, pop). */
    fun onEnsureName(ticker: String) {}

    /** Loads the key numbers, filings and notes of the Name page showing [ticker] again. */
    fun onRetryCompany(ticker: String) {}

    /** Saves a change to one of the person's checks on [ticker]: null once the server has it, else what went wrong, in words. */
    suspend fun onSaveCheck(ticker: String, change: CheckChange): String? = null

    /** Loads the person's checks on [ticker] again. */
    fun onRetryChecks(ticker: String) {}

    /** Pushes `CompareNames(tickers)` (a `ComparePick` key each, at most five, the table's limit) and loads the figures. */
    fun onOpenCompareNames(tickers: List<String>) {}

    /** A `CompareNames` entry is on screen but `UiState.compareNames` holds other tickers. */
    fun onEnsureCompareNames(tickers: List<String>) {}

    /** Loads the years and quarters these companies can be compared on into `UiState.comparePeriods`, where missing. */
    fun onEnsureComparePeriods(tickers: List<String>) {}

    /** Pushes the page that picks a Research tool's companies ([use]: a `ResearchSetupFor` key), [tickers] ticked. */
    fun onOpenResearchSetup(use: String, tickers: List<String>) {}

    /** Keeps how the person set up the Research tools. */
    fun onSetResearch(value: ResearchSettings) {}

    /** Pushes the DCF calculator; without a [ticker] it asks for a company. */
    fun onOpenDcf(ticker: String?) {}

    /** The DCF calculator is open on [ticker] but `UiState.dcfCompany` holds another company, or a failed load. */
    fun onEnsureDcf(ticker: String) {}

    /** Pushes "What happened since I bought?" for [ticker]. */
    fun onOpenAutopsy(ticker: String) {}

    /** The page is open on [ticker] but `UiState.autopsy` holds another company, or a failed load; [again]: read it anew. */
    fun onEnsureAutopsy(ticker: String, again: Boolean = false) {}

    /** The page of another [day] the person bought it. */
    fun onAutopsyDay(ticker: String, day: LocalDate) {}

    /** In place of the purchase of the day [replaces], or one more. Null once the server has it, else what went wrong, in words. */
    suspend fun onSavePurchase(ticker: String, draft: PurchaseDraft, replaces: LocalDate?): String? = null
    suspend fun onDeletePurchase(ticker: String, day: LocalDate): String? = null

    /** Pushes `CompareReports(older, newer)` and loads both reports. */
    fun onOpenCompareReports(reportIdA: String, reportIdB: String) {}

    /** A `CompareReports` entry is on screen but `UiState.compareReports` holds another pair. */
    fun onEnsureCompareReports(reportIdA: String, reportIdB: String) {}

    /** The Inbox tab, filtered to [category] (null: every alert). */
    fun onOpenInbox(category: String?) {}

    /** The Inbox tab showing only [ticker]'s alerts, under a removable chip (Name's "See alerts", 5.11 item 3). */
    fun onOpenInboxFor(ticker: String) {}

    /** The Names tab with its add field focused (Home's empty "Add a name", 5.6). */
    fun onOpenNamesToAdd() {}

    /** The Names tab with the holdings CSV import open (You > Portfolio, 5.22). */
    fun onOpenHoldingsImport() {}
    fun onResumeLastViewed(report: LastViewedReport) {}
    fun onDismissResumeCard() {}

    // ---- Today

    /** `GET /v1/today` again: news, results dates and the calendar. */
    fun onRefreshToday() {}
    fun onOpenTodayCalendar() {}
    fun onOpenTodayStory() {}

    /** `GET /v1/stories` again: the weekly company stories. */
    fun onRefreshStories() {}
    fun onOpenCompanyStories() {}

    /** The story [id] has been in view: it is not new any more. Kept on the phone only. */
    fun onStorySeen(id: String) {}

    /** Sets or removes the 08:00 message on the day of [reminder]. */
    fun onSetReminder(reminder: TodayReminder, on: Boolean) {}

    /** Keeps [guess] on the phone, in place of an earlier one on the same quarter. */
    fun onGuess(guess: TodayGuess) {}

    /** The sales of [ticker] up to [quarterEnd] have been shown: they are not new any more. */
    fun onSalesSeen(ticker: String, quarterEnd: LocalDate) {}

    fun onRefreshPulse() {}
    fun onSelectMacroRange(days: Int) {}
    fun onRefreshMacro() {}

    // ---- Names

    fun onRefreshNames() {}
    /** Follow [ticker] ("Added X to Names"). The Names board's own field adds the row in place: no message there. */
    fun onAddName(ticker: String) {}
    fun onAddNameFromBoard(ticker: String) {}
    /** Names showed the last refused follow ([UiState.watchlistAddFailure]); it is cleared. */
    fun onAddFailureShown() {}
    fun onRemoveName(ticker: String) {}

    /**
     * Unfollow from outside Names (Name's follow toggle, the report bar): like [onRemoveName], and the snackbar
     * says it once the server has the new list (Names shows its own snackbar with Undo instead).
     */
    fun onUnfollowName(ticker: String) { onRemoveName(ticker) }

    /**
     * The report bar's bookmark (phone test D-02): flips at once, and fast taps end with the server holding the last
     * tap's state ("Added/Removed X" once it does).
     */
    fun onSetFollowing(ticker: String, on: Boolean) { if (on) onAddName(ticker) else onUnfollowName(ticker) }

    /** Server ticker suggestions for a typed query (Names' add field, the Research field). */
    fun onSearchTickers(query: String) {}

    /** Fills `UiState.allNotes` from the notes cache. */
    fun onLoadAllNotes() {}

    /** Fills `UiState.notesTrails[ticker]`. */
    fun onLoadNotesTrail(ticker: String) {}

    /**
     * Saves [text] as the note of [reportId] (any report, or a company by its `companyNoteKey`): true once the server has it. Name's
     * NoteBlock autosave; no snackbar (the block's footer says Saved).
     */
    suspend fun onSaveNoteFor(reportId: String, text: String): Boolean = false

    /** The same save, fire and forget in the ViewModel's scope (Name left while an edit was pending). */
    fun onSaveNoteOnLeave(reportId: String, text: String) {}
    suspend fun onImportHoldingsCsv(csv: String): Result<HoldingsImportResultView> =
        Result.failure(UnsupportedOperationException("preview"))

    /** The text of the CSV file with your companies. */
    suspend fun onExportCompanies(): Result<String> = Result.failure(UnsupportedOperationException("preview"))

    // ---- Inbox

    fun onRefreshInbox() {}
    fun onSubmitAlertFeedback(alertId: String, feedback: String) {}
    fun onMuteAlert(alertId: String) {}
    fun onMarkInboxSeen() {}

    // ---- Research and the report

    fun onTickerChange(ticker: String) {}

    /** History: reload the report list (pull to refresh, Try again). */
    fun onRefreshHistory() {}

    /** Search (5.27): local hits at once, then server tickers. Blank clears the results. */
    fun onSearch(query: String) {}

    /** A submitted search is kept among the last eight (5.27 "Recent searches when empty"). */
    fun onAddRecentSearch(query: String) {}
    fun onClearRecentSearches() {}
    fun onReportNoteChange(content: String) {}
    fun onSaveReportNote() {}
    fun onGenerateOppositeCase() {}
    fun onRefreshConviction() {}
    /** Loads the conviction journal of [ticker] (Name entry and paging). */
    fun onRefreshConvictionFor(ticker: String) {}
    fun onRunScenario(years: Int?, growth: Double?, wacc: Double?) {}
    fun onSubmitReportFeedback(code: String, message: String) {}
    fun onNotify(message: String) {}
    fun onRefreshPageToken(onResult: (String?) -> Unit) { onResult(null) }
    fun onRefreshWarRoom() {}

    /** The open War Room's auto-refresh (5.5/5.19, every 60 s while Live): no "loaded" message. */
    fun onAutoRefreshWarRoom() {}
    fun onRefreshScenarioTemplates() {}
    fun onSelectScenarioTemplate(scenarioId: String) {}
    fun onRunScenarioStress(scenarioId: String?) {}
    fun onOpenScenarioRun(runId: String, scenarioId: String?) {}

    // ---- You

    fun onSetNotificationsEnabled(enabled: Boolean) {}
    fun onSetBiometricLock(enabled: Boolean) {}
    fun onSetNotificationPreference(type: String, enabled: Boolean) {}

    /** The Inbox's "Turn off alerts like this": the preference off, confirmed by the Inbox's own snackbar. */
    fun onDisableAlertType(type: String) { onSetNotificationPreference(type, false) }
    fun onSaveApiBaseUrl(url: String) {}
    fun onRefreshConvictionInsights() {}
    fun onSetAppearance(value: AppearancePrefs) {}

    /**
     * Moves this phone to the data behind another recovery code. [onResult] gets null once the phone uses it, else
     * what went wrong, in words.
     */
    fun onUseRecoveryCode(typed: String, onResult: (error: String?) -> Unit) { onResult(null) }

    /** [onUseRecoveryCode], although the notes in `UiState.codeLeavesNotes` are lost by it: the person has seen them. */
    fun onUseRecoveryCodeAnyway(typed: String, onResult: (error: String?) -> Unit) = onUseRecoveryCode(typed, onResult)

    /**
     * Settings > Report a problem: sends [text] to the people who run Thesis. [onResult] gets null once it is sent,
     * else what went wrong, in words.
     */
    fun onSendMessage(text: String, onResult: (error: String?) -> Unit) { onResult(null) }

    // ---- Messages

    fun onMessageShown() {}

    /** The user tapped the snackbar action published with a message (`UiState.activeMessageAction`). */
    fun onMessageAction(action: MessageAction) {}
}

/**
 * What only the Android app can provide: Activity-bound actions and screens that the harness cannot compile
 * (WebView, Vico charts, app assets, `viewModel()`). `ThesisApp` builds the real one; previews use the
 * defaults, which draw nothing.
 */
class ShellPlatform(
    val exportPulsePdf: () -> Unit = {},
    val openSystemNotificationSettings: () -> Unit = {},
    /** Opens Google Play's payment window for [com.thesis.mobile.ui.UiState.deepDiveOffer]; it needs the Activity. */
    val buyDeepDive: (ticker: String) -> Unit = {},
    /** `BuildConfig.DEBUG`: the API base URL switch in You. */
    val showDeveloperOptions: Boolean = false,
    val sampleDeepDive: @androidx.compose.runtime.Composable (
        padding: androidx.compose.foundation.layout.PaddingValues,
        onFollowName: () -> Unit,
        onDismiss: () -> Unit
    ) -> Unit = { _, _, _ -> },
    /**
     * Hands [text] to the system share sheet as a document named [fileName] (the notes export, 5.22; a note from
     * Name). Previews ignore it.
     */
    val shareText: (fileName: String, text: String) -> Unit = { _, _ -> },
    val deleteAccountSection: @androidx.compose.runtime.Composable () -> Unit = {},
    /** The Activity is RESUMED (in front of the user). Timers such as the War Room auto-refresh run only then. */
    val isResumed: Boolean = true,
    /**
     * Draws [content] with the system back handlers registered inside it switched off while `covered` is true.
     * The shell wraps the report base layer in it: the report's WebView registers `BackHandler(canGoBack)` (go back
     * within the page), and while a pushed screen, or a modal covers the report, system back must
     * reach the shell, not rewind the hidden page. Android provides a detached `OnBackPressedDispatcher` while
     * covered; previews have no back dispatcher and just draw [content].
     */
    val backScope: @androidx.compose.runtime.Composable (
        covered: Boolean,
        content: @androidx.compose.runtime.Composable () -> Unit
    ) -> Unit = { _, content -> content() },
    /**
     * The visible page has a HeroBand under the status bar ([ScreenChrome.overHero], 2.7): the status bar icons
     * turn light in both themes until it collapses. `ThesisApp` applies it to the window; previews ignore it.
     */
    val onStatusBarOverHero: (Boolean) -> Unit = {}
)
