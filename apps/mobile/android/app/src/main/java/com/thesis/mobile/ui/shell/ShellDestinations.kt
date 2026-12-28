package com.thesis.mobile.ui.shell

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.snap
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.ownedPeriods
import com.thesis.mobile.ui.RefreshFailure
import com.thesis.mobile.ui.UiState
import com.thesis.mobile.ui.components.showThesisSnackbar
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.navigation.DeepLinkRouter
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.navigation.warRoomsInEarningsWindow
import com.thesis.mobile.ui.screens.AutopsyScreen
import com.thesis.mobile.ui.screens.BoardInputs
import com.thesis.mobile.ui.screens.CompareReportsScreen
import com.thesis.mobile.ui.screens.DeepDiveOfferScreen
import com.thesis.mobile.ui.screens.DeepDivePickScreen
import com.thesis.mobile.ui.screens.DeepDiveScreen
import com.thesis.mobile.ui.screens.DeepDiveWebPageAccess
import com.thesis.mobile.ui.screens.HistoryFilter
import com.thesis.mobile.ui.screens.HistoryScreen
import com.thesis.mobile.ui.screens.TodayCalendarScreen
import com.thesis.mobile.ui.screens.TodayScreen
import com.thesis.mobile.ui.screens.TodayStoryScreen
import com.thesis.mobile.ui.screens.InboxScreen
import com.thesis.mobile.ui.screens.NameAnchor
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.screens.NamesScreen
import com.thesis.mobile.model.notedCompanies
import com.thesis.mobile.ui.screens.NotesMarkdown
import com.thesis.mobile.ui.screens.PulseScreen
import com.thesis.mobile.ui.screens.ResearchSetupFor
import com.thesis.mobile.ui.screens.SearchScreen
import com.thesis.mobile.ui.screens.SettingsScreen
import com.thesis.mobile.ui.screens.WarRoomScreen
import com.thesis.mobile.ui.screens.WeeklyDigestScreen
import com.thesis.mobile.ui.screens.compareStart
import com.thesis.mobile.ui.screens.latestBoardReports
import com.thesis.mobile.ui.screens.nameNeighbours
import com.thesis.mobile.ui.screens.namePagerOf
import com.thesis.mobile.ui.screens.namesBoardOrder
import com.thesis.mobile.ui.screens.report.ReportHostExtras
import com.thesis.mobile.ui.screens.report.ReportOpeningBar
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.macroStressLabel
import com.thesis.mobile.ui.today.ChapterKind
import com.thesis.mobile.ui.today.todayNotes
import com.thesis.mobile.ui.today.newerReports
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How often an open War Room refreshes itself while Live (5.19: every 60 s, only while Live and resumed). */
internal const val WAR_ROOM_REFRESH_MS = 60_000L

/** `WarRoomView.status` of a room whose earnings call is under way (`earningsWarRoomStates` "live"). */
private const val WAR_ROOM_LIVE = "live"

/**
 * The screen for one stack entry. [padding] is the entry's own inner padding (its top bar, the bottom bar when
 * its destination shows it, and system insets); screens that take no padding parameter are padded here.
 */
@Composable
internal fun ShellContentScope.Content(entry: NavEntry, padding: PaddingValues) {
    when (val destination = entry.destination) {
        Destination.Today -> TodayRoot(padding)
        Destination.Names -> NamesRoot(padding)
        // A build or an open always pushes its own entry (DeepDiveRunning, Report), which shows its error; the
        // root keeps its field and recent list whatever the shared deepDiveError says.
        Destination.Research -> ResearchRoot(padding)
        Destination.Inbox -> InboxRoot(padding)
        is Destination.Pulse -> {
            // Like Report(id) and WarRoom(id): a restored or revisited entry asks for its issue again (its day, or the
            // latest when a past day replaced it). Only while it is the top entry, so the entry under a predictive-back
            // preview does not load early.
            val onTop = navigator.tabTop.entryId == entry.entryId
            LaunchedEffect(entry.entryId, onTop) {
                if (onTop) actions.onEnsurePulse(destination.date)
            }
            // The cached copy after a failed refresh: the hero's banner names it ("Offline · showing this issue").
            val cachedFailure = state.pulseFailureKind?.takeIf { state.pulseLoadedFromCache && state.pulseReport != null }
            PulseScreen(
                pulse = state.pulseReport,
                watchlist = state.watchlist,
                onBack = { actions.onBack() },
                onRunDeepDive = actions::onRunDeepDive,
                onExportPdf = platform.exportPulsePdf,
                // A dated entry refreshes its own day: the latest issue would replace it under a header naming
                // another date.
                onRefresh = {
                    val day = destination.date
                    if (day != null) actions.onReloadPulse(day) else actions.onRefreshPulse()
                },
                padding = padding,
                loading = state.pulseReport == null && state.isPulseRefreshing,
                error = state.pulseError ?: cachedFailure?.let(RefreshFailure::cachedPulseMessage),
                refreshing = state.isPulseRefreshing,
                isExporting = state.isExportingPulse,
                exportDoneAt = state.pulseExportDoneAt,
                pulseFailure = state.pulseFailureKind,
                monitorSnapshots = state.monitorSnapshots,
                onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
                initialChapter = destination.chapter?.let { name -> ChapterKind.entries.firstOrNull { it.name == name } }
            )
        }
        Destination.TodayCalendar -> TodayCalendarScreen(
            view = state.today,
            failed = state.todayFailed,
            reminders = state.todayReminders,
            padding = padding,
            onRefresh = actions::onRefreshToday,
            onSetReminder = actions::onSetReminder,
            onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        )
        Destination.TodayStory -> TodayStoryScreen(
            view = state.today,
            failed = state.todayFailed,
            reminders = state.todayReminders,
            padding = padding,
            onRefresh = actions::onRefreshToday,
            onSetReminder = actions::onSetReminder,
            onClose = { actions.onBack() },
            memory = state.todayMemory,
        )
        Destination.CompanyStories -> CompanyStoriesEntry(padding)
        Destination.MacroStress -> MacroStressEntry(padding)
        is Destination.WeeklyDigest -> WeeklyDigestScreen(
            digestDate = destination.date,
            sentimentCurrent = state.sentimentCurrent,
            watchlist = state.watchlist,
            monitorSnapshots = state.monitorSnapshots,
            pulse = state.pulseReport,
            onOpenDashboard = actions::onOpenMacroStress,
            onBack = { actions.onBack() },
            padding = padding,
            sentimentHistory = state.sentimentHistory,
            alerts = state.alertLedger,
            stateChanges = state.weeklyStateChanges,
            reportSummaries = state.reportSummaries,
            onOpenReport = { reportId, ticker -> actions.onOpenReport(reportId, ticker) },
            onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
            onOpenInbox = { category -> actions.onOpenInbox(category) },
            onOpenPulse = { actions.onOpenPulse(null) },
            loading = state.sentimentCurrent == null && state.isMacroRefreshing
        )
        is Destination.History -> {
            val rowBounds = remember { RowBounds() }
            HistoryScreen(
                historyItems = state.reportHistory,
                onBack = { actions.onBack() },
                // A report grows from the tapped row (4.5 container transform; PR-4b); a Pulse issue keeps the shared axis
                // (AppNavigator drops its origin).
                onOpenReport = { item -> navigator.pushFrom(rowBounds.take()) { actions.onOpenHistoryItem(item) } },
                onReportBounds = { _, bounds -> rowBounds.capture(bounds) },
                padding = padding,
                // A failed first load is an answer too: the skeleton ends on the failed state with Try again.
                // The phone's own copy of the list shows at once.
                loaded = state.reportHistoryLoaded || state.historyLoadError != null || state.reportHistory.isNotEmpty(),
                refreshing = state.isHistoryLoading && state.reportHistoryLoaded,
                error = state.historyLoadError,
                onRefresh = actions::onRefreshHistory,
                companyNames = state.companyNames,
                filingPeriods = state.filingPeriods,
                notedReportIds = state.notedReportIds,
                onCompareReports = actions::onOpenCompareReports,
                onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
                openedAtMs = state.reportOpenedAtMs,
                continueReading = state.lastViewedReport,
                initialFilter = HistoryFilter.entries.firstOrNull { it.name.equals(destination.filter, ignoreCase = true) }
                    ?: HistoryFilter.All
            )
        }
        is Destination.Report -> ReportEntry(entry, destination.reportId, destination.ticker, classic = false, padding = padding)
        is Destination.ReportClassic ->
            ReportEntry(entry, destination.reportId, destination.ticker, classic = true, padding = padding)
        // Loading only while this entry's own build runs. MainViewModel drops a running entry restored after its
        // job ended (dropIdleRunningEntries); should one still show with no job, it shows its build's error (or
        // that the build is no longer running) with a retry, instead of spinning forever. Another name's build
        // (started from another tab after this one ended) never shows here: neither its progress nor its error.
        // Retry always builds this entry's company and period, never the shared selectedTicker (the Research field).
        is Destination.DeepDiveRunning -> {
            val dive = destination.dive
            val offer = state.deepDiveOffer?.takeIf { it.dive == dive }
            if (offer != null) {
                DeepDiveOfferScreen(
                    offer = offer,
                    preview = state.deepDiveOfferPreview?.takeIf { it.dive == dive },
                    padding = padding,
                    onBuy = { platform.buyDeepDive(offer.ticker) },
                    onCheckAgain = { actions.onRefreshDeepDiveOffer(dive) },
                    restore = state.deepDiveRestore,
                    onRestore = { order -> actions.onRestorePurchase(dive, order) }
                )
                return
            }
            val own = state.deepDiveBuild == dive
            DeepDiveScreenFor(
                report = null,
                isLoading = own && state.isDeepDiveRunning,
                errorMessage = (if (own) state.deepDiveError else null) ?: buildEndedMessage(dive.name),
                padding = padding,
                classic = false,
                onRetry = { actions.onRetryDeepDive(dive) },
                ticker = destination.ticker,
                buildName = dive.name,
                building = true,
                jobStatus = if (own) state.jobStatus else null
            )
        }
        is Destination.DeepDivePick -> DeepDivePickEntry(entry, destination.ticker.trim().uppercase(), padding)
        is Destination.WarRoom -> {
            val id = destination.warRoomId
            val warRoom = state.warRoom?.takeIf { id == null || it.warRoomId == id }
            // Only while it is the top entry (like Pulse): the page under a held back gesture is composed too, and
            // a cancelled gesture must not switch the one War Room the ViewModel holds.
            val onTop = navigator.tabTop.entryId == entry.entryId
            LaunchedEffect(entry.entryId, onTop) {
                if (onTop && id != null && state.warRoom?.warRoomId != id) actions.onEnsureWarRoom(id)
            }
            // Auto-refresh (5.19): every 60 s, only while the room is Live, this entry is the visible top (no
            // modal over it) and the Activity is resumed. Leaving any of those cancels the loop; coming back
            // starts a new one. Silent: no "loaded" snackbar from a background refresh.
            val refreshing = warRoom?.status.equals(WAR_ROOM_LIVE, ignoreCase = true) &&
                platform.isResumed &&
                navigator.tabTop.entryId == entry.entryId &&
                navigator.modalStack.isEmpty()
            LaunchedEffect(entry.entryId, refreshing) {
                while (refreshing) {
                    delay(WAR_ROOM_REFRESH_MS)
                    actions.onAutoRefreshWarRoom()
                }
            }
            WarRoomScreen(
                warRoom = warRoom,
                errorMessage = state.warRoomError,
                onRefresh = actions::onRefreshWarRoom,
                padding = padding,
                onBack = { actions.onBack() },
                isLoading = state.isWarRoomLoading && warRoom == null,
                refreshing = state.isWarRoomLoading && warRoom != null,
                onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
                onOpenReport = { reportId -> actions.onOpenReport(reportId) }
            )
        }
        is Destination.ScenarioStress -> ScenarioStressEntry(entry, destination, padding)
        Destination.You, is Destination.YouPage -> SettingsScreen(
            padding = padding,
            currentApiBaseUrl = state.apiBaseUrl,
            convictionInsights = state.convictionInsights,
            convictionInsightsError = state.convictionInsightsError,
            recoveryCode = state.recoveryCode,
            recoveryCodeBackedUp = state.recoveryCodeBackedUp,
            notificationsEnabled = state.notificationsEnabled,
            biometricSupported = state.biometricSupported,
            biometricLockEnabled = state.biometricLockEnabled,
            notificationPreferences = state.notificationPreferences,
            onSetNotifications = actions::onSetNotificationsEnabled,
            onSetBiometricLockEnabled = actions::onSetBiometricLock,
            onSetNotificationPreference = actions::onSetNotificationPreference,
            onSaveApiBaseUrl = actions::onSaveApiBaseUrl,
            onRefreshConvictionInsights = actions::onRefreshConvictionInsights,
            onUseRecoveryCode = actions::onUseRecoveryCode,
            codeLeavesNotes = state.codeLeavesNotes,
            onUseRecoveryCodeAnyway = actions::onUseRecoveryCodeAnyway,
            onOpenSystemNotificationSettings = platform.openSystemNotificationSettings,
            showDeveloperOptions = platform.showDeveloperOptions,
            deleteAccountSection = platform.deleteAccountSection,
            appearance = state.appearance,
            onSetAppearance = actions::onSetAppearance,
            notes = state.allNotes,
            onLoadNotes = actions::onLoadAllNotes,
            onExportNotes = { fileName, markdown -> platform.shareText(fileName, markdown) },
            onImportHoldings = actions::onOpenHoldingsImport,
            onSendMessage = actions::onSendMessage
        )
        Destination.Search -> SearchEntry(padding)
        is Destination.Name -> NameEntry(entry, destination, padding)
        is Destination.CompareReports -> CompareReportsEntry(entry, destination, padding)
        is Destination.CompareNames -> CompareNamesEntry(entry, destination, padding)
        is Destination.ResearchSetup -> ResearchSetupEntry(destination, padding)
        is Destination.Dcf -> DcfEntry(entry, destination, padding)
        is Destination.Autopsy -> AutopsyEntry(entry, destination.ticker, padding)
    }
}

/** "What happened since I bought?", the Investment Autopsy. */
@Composable
private fun ShellContentScope.AutopsyEntry(entry: NavEntry, ticker: String, padding: PaddingValues) {
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(ticker, onTop) { if (onTop) actions.onEnsureAutopsy(ticker) }
    AutopsyScreen(
        ticker = ticker,
        page = state.autopsy,
        onSave = { draft, replaces -> actions.onSavePurchase(ticker, draft, replaces) },
        onDelete = { day -> actions.onDeletePurchase(ticker, day) },
        onDay = { day -> actions.onAutopsyDay(ticker, day) },
        onRetry = { actions.onEnsureAutopsy(ticker, again = true) },
        onBack = { actions.onBack() },
        companyName = state.companyNames[ticker],
        padding = padding,
    )
}

/** "Which Deep Dive?": the year or the quarter, before every new Deep Dive. */
@Composable
private fun ShellContentScope.DeepDivePickEntry(entry: NavEntry, ticker: String, padding: PaddingValues) {
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(ticker, onTop) { if (onTop) actions.onEnsurePeriods(ticker) }
    DeepDivePickScreen(
        ticker = ticker,
        periods = state.deepDivePeriods?.takeIf { it.ticker == ticker },
        companyName = state.companyNames[ticker],
        owned = remember(state.reportHistory, ticker) { state.reportHistory.ownedPeriods(ticker) },
        writing = state.deepDiveBuild?.takeIf { state.isDeepDiveRunning && it.ticker == ticker },
        padding = padding,
        onStart = { period -> actions.onStartDeepDive(DeepDiveKey(ticker, period)) },
        onOpen = { reportId -> actions.onOpenReport(reportId, ticker) },
        onRetry = { actions.onRetryPeriods(ticker) },
    )
}

/** The Companies root (5.10). Every Compare on it opens the page where any US company can be picked. */
@Composable
private fun ShellContentScope.NamesRoot(padding: PaddingValues) {
    val messages = rememberCoroutineScope()
    NamesScreen(
        padding = padding,
        watchlist = state.watchlist,
        monitorSnapshots = state.monitorSnapshots,
        alerts = state.alertLedger,
        focusTicker = navigator.namesFocusTicker,
        onRefresh = actions::onRefreshNames,
        onAddTicker = actions::onAddNameFromBoard,
        onRemoveTicker = actions::onRemoveName,
        warRoomByTicker = warRoomsInEarningsWindow(state.alertLedger),
        onOpenWarRoom = actions::onOpenWarRoom,
        onImportHoldingsCsv = { csv -> actions.onImportHoldingsCsv(csv) },
        onRunDeepDive = actions::onRunDeepDive,
        onOpenResearch = actions::onOpenResearchFor,
        liveWarRooms = liveWarRoomTickers(),
        refreshing = state.isBoardRefreshing,
        loaded = state.watchlistLoaded,
        // A failed first load ends the skeleton with the failed state and its Try again (5.10).
        error = state.watchlistLoadError,
        snapshotDeltas = state.snapshotDeltas,
        lastVisitAtMs = state.lastNamesVisitAtMs,
        allNotes = state.allNotes,
        companyNames = state.companyNames,
        latestReports = latestBoardReports(state.reportHistory, state.filingPeriods),
        reportsLoaded = state.reportHistoryLoaded,
        namePrices = state.namePrices,
        companyScores = state.companyScores,
        tickerSuggestions = state.tickers,
        density = state.appearance.namesDensity,
        onDensityChange = { actions.onSetAppearance(state.appearance.copy(namesDensity = it)) },
        onQueryTickers = actions::onSearchTickers,
        onLoadNotes = actions::onLoadAllNotes,
        // The row's bounds: Name grows from the tapped row (4.5 container transform).
        onOpenName = { ticker, pagerScope, bounds ->
            navigator.pushFrom(bounds) { actions.onOpenNameIn(ticker, pagerScope, null) }
        },
        onOpenNotes = { ticker -> actions.onOpenNameIn(ticker, null, Destination.Name.ANCHOR_NOTES) },
        onWriteNote = { ticker -> actions.onOpenNameIn(ticker, null, Destination.Name.ANCHOR_WRITE_NOTE) },
        onOpenReport = { reportId, ticker -> actions.onOpenReport(reportId, ticker) },
        onCompare = actions::onOpenCompareNames,
        // The last comparison, else your Deep Dives and companies, as Research starts it.
        onOpenCompare = {
            actions.onOpenResearchSetup(
                ResearchSetupFor.Compare.key,
                compareStart(state.researchSettings, state.reportHistory, state.watchlist),
            )
        },
        onCompareWith = { ticker -> actions.onOpenResearchSetup(ResearchSetupFor.Compare.key, listOf(ticker)) },
        onExportNotes = { exportNotes() },
        onExportCompanies = actions::onExportCompanies,
        onShowMessage = { message -> messages.launch { snackbarHostState.showThesisSnackbar(message) } },
        onShowUndo = { message, action ->
            // The Undo answers the row the reader just removed: it replaces any snackbar on screen instead of
            // waiting behind it (as the Inbox's quiet and turn-off do).
            snackbarHostState.currentSnackbarData?.dismiss()
            snackbarHostState.showThesisSnackbar(message, action) == SnackbarResult.ActionPerformed
        },
        focusAddField = navigator.namesFocusAdd,
        openImport = navigator.namesOpenImport,
        onRequestHandled = navigator::clearNamesRequests,
        removeFailure = state.watchlistRemoveFailure,
        addFailure = state.watchlistAddFailure,
        onAddFailureShown = actions::onAddFailureShown,
    )
}

/** Most names Compare names lines up (the kit table's value columns). */
internal const val COMPARE_NAMES_MAX = ResearchSettings.COMPARE_MAX

/** Tickers whose War Room is in its Live phase (the open room's status, `WAR_ROOM_LIVE`). */
private fun ShellContentScope.liveWarRoomTickers(): Set<String> =
    state.warRoom
        ?.takeIf { it.status.equals(WAR_ROOM_LIVE, ignoreCase = true) }
        ?.ticker?.trim()?.uppercase()?.ifBlank { null }
        ?.let { setOf(it) }
        .orEmpty()

/** Every note as one Markdown document, to the system share sheet (Names' Notes view, You > Your notes). */
private fun ShellContentScope.exportNotes() {
    val zone = ZoneId.systemDefault()
    val today = LocalDate.now(zone)
    platform.shareText(NotesMarkdown.fileName(today), NotesMarkdown.build(state.allNotes, today, zone))
}

/**
 * The Inbox root. Its filter (category chip and name scope) lives in the navigator, so one asked for by another
 * screen (the weekly digest, Name's "See alerts") survives the tab switch. Quiet times come from the notification
 * preferences once they have loaded (a quiet covers its whole type, as You shows it).
 */
@Composable
private fun ShellContentScope.InboxRoot(padding: PaddingValues) {
    InboxScreen(
        padding = padding,
        alerts = state.alertLedger,
        // 5.21: a failed load shows in the list (or its banner); action errors are the snackbar's only.
        inboxError = state.inboxLoadError,
        onRefresh = actions::onRefreshInbox,
        onOpenAlert = actions::onOpenAlert,
        // An alert whose route only lands back on Inbox has nothing to open (5.5 race fixes, audit A).
        canOpenAlert = DeepLinkRouter::alertHasDestination,
        onSubmitFeedback = actions::onSubmitAlertFeedback,
        onQuietAlertType = actions::onMuteAlert,
        onDisableAlertType = actions::onDisableAlertType,
        isRefreshing = state.isInboxRefreshing,
        isLoading = !state.inboxLoaded,
        lastInboxVisitAtMs = state.lastInboxVisitAtMs.takeIf { it > 0L },
        onMarkAllSeen = actions::onMarkInboxSeen,
        onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        onOpenNameAtChanges = actions::onOpenNameAtChanges,
        onOpenWarRoom = actions::onOpenWarRoom,
        selectedCategory = navigator.inboxCategory,
        selectedTicker = navigator.inboxTicker,
        categoryRequested = navigator.inboxCategoryRequested,
        onSelectCategory = navigator::selectInboxCategory,
        onClearTicker = navigator::clearInboxTicker,
        quietUntilByType = state.notificationPreferences
            .takeIf { state.notificationPreferencesLoaded }
            ?.associate { it.type.trim().lowercase() to it.quietUntil },
        refreshError = state.inboxLoadError?.takeIf { state.alertLedger.isNotEmpty() },
        inboxErrorKey = state.inboxErrorSeq,
        snackbarHostState = snackbarHostState
    )
}

/** Search (5.27, modal): the query lives with the entry; results come from the ViewModel's search. */
@Composable
private fun ShellContentScope.SearchEntry(padding: PaddingValues) {
    // A new Search starts empty. Opening a result closes the Search modal, and seeding from the last results put the
    // old text back with the cursor at its end, so typing AAPL after MSFT searched "MSFTAAPL" (phone re-test R-6).
    // The old query is in Recent searches; rememberSaveable still restores the text after process death.
    var query by rememberSaveable { mutableStateOf("") }
    // A query restored after process death has no results in the new ViewModel: ask again, so the screen never
    // waits on a search nobody started.
    LaunchedEffect(Unit) {
        if (query.isNotBlank() && state.searchResults?.query != query) actions.onSearch(query)
    }
    SearchScreen(
        query = query,
        onQueryChange = { typed ->
            query = typed
            actions.onSearch(typed)
        },
        results = state.searchResults?.takeIf { query.isNotBlank() },
        onBack = { actions.onBack() },
        padding = padding,
        recentSearches = state.recentSearches,
        onPickRecent = { recent ->
            query = recent
            actions.onSearch(recent)
        },
        onClearRecent = actions::onClearRecentSearches.takeIf { state.recentSearches.isNotEmpty() },
        companyNames = state.companyNames,
        filingPeriods = state.filingPeriods,
        notedReportIds = state.notedReportIds,
        onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        onOpenReport = { reportId -> actions.onOpenReport(reportId) },
        onOpenNote = { ticker, reportId ->
            if (ticker.isNullOrBlank()) {
                actions.onOpenReport(reportId)
            } else {
                // Name at "Your notes", on the matched note's own trail entry (PR-4b, WP-K).
                actions.onOpenNameIn(ticker, null, Destination.Name.noteEntryAnchor(reportId))
            }
        },
        onSubmit = actions::onAddRecentSearch
    )
}

/**
 * A `Name(ticker)` entry (5.11). The pager walks the board in the order the Names root shows it ([namesBoardOrder]
 * with the same inputs), and paging replaces this entry with the neighbour's.
 */
@Composable
private fun ShellContentScope.NameEntry(entry: NavEntry, destination: Destination.Name, padding: PaddingValues) {
    val ticker = destination.ticker.trim().uppercase()
    val onTop = navigator.top.entryId == entry.entryId
    // Also when the person comes back to the app: new results may have come in meanwhile.
    LaunchedEffect(ticker, onTop, platform.isResumed) {
        if (onTop && platform.isResumed) actions.onEnsureName(ticker)
    }
    // The journal is one shared list (the last report's ticker), so Name loads its own.
    LaunchedEffect(ticker, onTop) {
        if (onTop) actions.onRefreshConvictionFor(ticker)
    }
    // The notes on other companies that name this one.
    LaunchedEffect(ticker, onTop) { if (onTop) actions.onLoadAllNotes() }
    val warRooms = warRoomsInEarningsWindow(state.alertLedger)
    val live = liveWarRoomTickers()
    val notedTickers = remember(state.allNotes) { notedCompanies(state.allNotes) }
    val order = remember(destination.pagerScope, state.watchlist, state.monitorSnapshots, state.alertLedger, state.snapshotDeltas, notedTickers, state.reportHistory, state.companyScores) {
        namesBoardOrder(
            destination.pagerScope,
            BoardInputs(
                watchlist = state.watchlist,
                snapshots = state.monitorSnapshots,
                alerts = state.alertLedger,
                deltas = state.snapshotDeltas,
                notedTickers = notedTickers,
                companyNames = state.companyNames,
                warRooms = warRooms,
                liveWarRooms = live,
                lastVisitAtMs = state.lastNamesVisitAtMs,
                reports = latestBoardReports(state.reportHistory, emptyMap()),
                scores = state.companyScores
            )
        )
    }
    val (previous, next) = nameNeighbours(order, ticker)
    val scope = rememberCoroutineScope()
    NameScreen(
        padding = padding,
        ticker = ticker,
        detail = state.nameDetail?.takeIf { it.ticker.equals(ticker, ignoreCase = true) },
        following = state.watchlist.any { it.equals(ticker, ignoreCase = true) },
        companyName = state.companyNames[ticker],
        score = state.companyScores[ticker],
        lastVisitAtMs = state.lastNamesVisitAtMs,
        warRoomId = warRooms[ticker],
        journal = state.convictionTimeline,
        pager = namePagerOf(order, ticker),
        warRoomLive = ticker in live,
        focusNote = destination.anchor == Destination.Name.ANCHOR_WRITE_NOTE,
        scrollTo = when {
            destination.anchor == Destination.Name.ANCHOR_NOTES -> NameAnchor.Notes
            Destination.Name.noteEntryOf(destination.anchor) != null -> NameAnchor.Notes
            destination.anchor == Destination.Name.ANCHOR_CHANGES -> NameAnchor.Changes
            destination.anchor == Destination.Name.ANCHOR_CHECKS -> NameAnchor.Checks
            else -> null
        },
        noteKey = Destination.Name.noteEntryOf(destination.anchor),
        onRetry = { actions.onEnsureName(ticker) },
        onRetryCompany = { actions.onRetryCompany(ticker) },
        onFollowChange = { on -> if (on) actions.onAddName(ticker) else actions.onUnfollowName(ticker) },
        onOpenReport = { reportId -> actions.onOpenReport(reportId, ticker) },
        onBuildReport = { actions.onRunDeepDive(ticker) },
        onUpdateReport = { period -> actions.onStartDeepDive(DeepDiveKey.of(ticker, period)) },
        onSaveNote = { reportId, text -> actions.onSaveNoteFor(reportId, text) },
        onLeaveNote = actions::onSaveNoteOnLeave,
        onShareNote = { text -> platform.shareText("$ticker note", text) },
        noteLinks = noteLinkTools(),
        onSaveCheck = { change -> actions.onSaveCheck(ticker, change) },
        onRetryChecks = { actions.onRetryChecks(ticker) },
        onOpenWarRoom = actions::onOpenWarRoom,
        onSeeAlerts = { actions.onOpenInboxFor(ticker) },
        onCompareReports = actions::onOpenCompareReports,
        onCompareWith = { actions.onOpenResearchSetup(ResearchSetupFor.Compare.key, listOf(ticker)) },
        onStressTest = { actions.onOpenScenarioStress(ticker) },
        onWorth = { actions.onOpenDcf(ticker) },
        onAutopsy = { actions.onOpenAutopsy(ticker) },
        onPrevious = previous?.let { neighbour -> { actions.onPageName(neighbour, destination.pagerScope) } },
        onNext = next?.let { neighbour -> { actions.onPageName(neighbour, destination.pagerScope) } },
        onShowMessage = { message -> scope.launch { snackbarHostState.showThesisSnackbar(message) } },
        onBack = { actions.onBack() }
    )
}

/**
 * A `CompareReports(older, newer)` entry (5.17): loads its pair when the ViewModel holds another one. Only while it
 * is the top entry: the page under a held back gesture is composed too, and a cancelled gesture loads nothing.
 */
@Composable
private fun ShellContentScope.CompareReportsEntry(entry: NavEntry, destination: Destination.CompareReports, padding: PaddingValues) {
    val a = destination.reportIdA
    val b = destination.reportIdB
    val onTop = navigator.tabTop.entryId == entry.entryId
    LaunchedEffect(a, b, onTop) { if (onTop) actions.onEnsureCompareReports(a, b) }
    val compare = state.compareReports?.takeIf { it.reportIdA == a && it.reportIdB == b }
    val ticker = (compare?.b?.ticker ?: compare?.a?.ticker)?.trim()?.uppercase()?.ifBlank { null }
    LaunchedEffect(ticker, onTop) { if (ticker != null && onTop) actions.onLoadNotesTrail(ticker) }
    CompareReportsScreen(
        state = compare,
        onBack = { actions.onBack() },
        padding = padding,
        notes = ticker?.let { state.notesTrails[it] }.orEmpty(),
        onRetry = { actions.onEnsureCompareReports(a, b) },
        onOpenReport = { reportId -> actions.onOpenReport(reportId, ticker) },
        onOpenChange = { reportId, _ -> actions.onOpenReport(reportId, ticker) },
        onOpenName = { t -> actions.onOpenNameIn(t, null, null) }
    )
}

/**
 * Today's root: Home, or the sample Deep Dive for a new account (no names, no reports). The two swap as a content
 * state change (4.4: out `Quick` `EaseExit`, in `Base` after 60 ms), never in one frame: the sample replaces Home
 * once the empty watchlist and history arrive, and "Not now" returns to Home. 150 ms crossfade under reduced
 * motion (4.8).
 */
@Composable
private fun ShellContentScope.TodayRoot(padding: PaddingValues) {
    val showSample = !sampleDismissed &&
        state.watchlistLoaded && state.watchlist.isEmpty() &&
        state.reportHistoryLoaded && state.reportHistory.isEmpty()
    val reduced = LocalReducedMotion.current
    AnimatedContent(
        targetState = showSample,
        modifier = Modifier.fillMaxSize(),
        transitionSpec = {
            val swap = if (reduced) {
                fadeIn(ThesisMotion.timed(reduced = false, durationMillis = ThesisMotion.Quick)) togetherWith
                    fadeOut(ThesisMotion.timed(reduced = false, durationMillis = ThesisMotion.Quick))
            } else {
                fadeIn(ThesisMotion.timed(reduced = false, ThesisMotion.Base, delayMillis = ThesisMotion.CrossfadeDelay)) togetherWith
                    fadeOut(ThesisMotion.timed(reduced = false, ThesisMotion.Quick, easing = ThesisMotion.EaseExit))
            }
            swap using SizeTransform(clip = false) { _, _ -> snap() }
        },
        label = "today-root"
    ) { sample ->
        if (sample) {
            platform.sampleDeepDive(
                padding,
                {
                    onDismissSample()
                    actions.onSelectTab(com.thesis.mobile.ui.navigation.ShellTab.Names)
                },
                onDismissSample
            )
        } else {
            TodayHome(padding)
        }
    }
}

@Composable
private fun ShellContentScope.TodayHome(padding: PaddingValues) {
    val memory = remember(state.todayMemory, state.allNotes) { state.todayMemory.copy(notes = todayNotes(state.allNotes, ZoneId.systemDefault())) }
    TodayScreen(
        view = state.today,
        refreshing = state.isTodayRefreshing,
        failed = state.todayFailed,
        reminders = state.todayReminders,
        padding = padding,
        onRefresh = actions::onRefreshToday,
        onOpenName = { ticker -> actions.onOpenNameIn(ticker, null, null) },
        onOpenNames = { actions.onSelectTab(com.thesis.mobile.ui.navigation.ShellTab.Names) },
        onAddName = actions::onOpenNamesToAdd,
        onOpenCalendar = actions::onOpenTodayCalendar,
        onOpenStory = { button -> navigator.pushFrom(button) { actions.onOpenTodayStory() } },
        onOpenPulse = { actions.onOpenPulse(null) },
        onOpenWeek = { actions.onOpenWeeklyDigest(state.sentimentCurrent?.marketDate) },
        onOpenPressure = actions::onOpenMacroStress,
        pressure = state.sentimentCurrent?.score?.takeUnless { it.isNaN() }?.let(::macroStressLabel),
        onSetReminder = actions::onSetReminder,
        memory = memory,
        newerReports = remember(state.today, state.reportHistory) { newerReports(state.today?.companies.orEmpty(), state.reportHistory) },
        onGuess = actions::onGuess,
        onSalesSeen = actions::onSalesSeen,
        stories = state.stories,
        storiesSeen = state.storiesSeen,
        onOpenStories = { button -> navigator.pushFrom(button) { actions.onOpenCompanyStories() } },
    )
}

/**
 * A `Report(id)` entry. The ViewModel holds one open report; when it holds another one (after a recreate, a
 * second report opened on another tab, or a build started from a screen pushed over this one) the entry asks
 * for its own again.
 *
 * The base layer keeps a report composed under pushed screens, so a key on `reportId` alone is not enough: the
 * effect also re-runs when the entry comes back on top, when the held report changes, and when an open
 * finishes. It asks only while the entry is on top and no open is in flight, and at most once per held report,
 * so a failed open shows its error (with a retry that opens this report again) instead of retrying in a loop.
 */
@Composable
private fun ShellContentScope.ReportEntry(
    entry: NavEntry,
    reportId: String,
    entryTicker: String?,
    classic: Boolean,
    padding: PaddingValues
) {
    val report = state.deepDiveReport?.takeIf { it.reportId == reportId }
    val onTop = navigator.tabTop.entryId == entry.entryId
    val heldId = state.deepDiveReport?.reportId
    var askedWhileHolding by remember(reportId) { mutableStateOf<String?>(NOT_ASKED) }
    LaunchedEffect(reportId, onTop, heldId, state.isOpeningReport) {
        if (onTop && heldId != reportId && !state.isOpeningReport && askedWhileHolding != (heldId ?: NONE_HELD)) {
            askedWhileHolding = heldId ?: NONE_HELD
            actions.onEnsureReport(reportId)
        }
    }
    DeepDiveScreenFor(
        report = report,
        isLoading = reportEntryLoading(reportId, state),
        errorMessage = state.deepDiveError,
        padding = padding,
        classic = classic,
        // The error card's button opens this stored report again; it never starts a new build (principle 11).
        onRetry = { actions.onEnsureReport(reportId) },
        retryLabel = OPEN_REPORT_AGAIN,
        ticker = report?.ticker ?: entryTicker,
        building = false,
        onReadTo = report?.let { rememberReading(entry.entryId, it, onTop) }
    )
}

/**
 * Follows how [report] is read while the question about paying may still be asked: told once at its end, or when the
 * entry goes after a good part of it. Null once there is nothing to ask.
 */
@Composable
private fun ShellContentScope.rememberReading(entryId: String, report: DeepDiveReportView, onTop: Boolean): ((Float) -> Unit)? {
    val asks = state.mayAskWouldPay && WouldPay.fits(report)
    val reading = remember(entryId, report.reportId) { ReportReading() }
    val inFront = asks && onTop && platform.isResumed && navigator.modalStack.isEmpty()
    LaunchedEffect(reading, inFront) {
        while (inFront && !reading.isFinished) {
            delay(READING_TICK_S * 1_000L)
            reading.onTick(READING_TICK_S)
        }
        if (inFront) actions.onReportRead(entryId, report, left = false)
    }
    DisposableEffect(reading) {
        onDispose { if (reading.wasRead) actions.onReportRead(entryId, report, left = true) }
    }
    return if (asks) reading::onReadTo else null
}

private const val READING_TICK_S = 5

/** A `Report(id)` entry is still opening its report (no report yet, no error). */
internal fun reportEntryLoading(reportId: String, state: UiState): Boolean =
    state.deepDiveReport?.reportId != reportId && (state.isOpeningReport || state.deepDiveError == null)

/** A `DeepDiveRunning` entry whose own build is not the one running or last run. */
private fun buildEndedMessage(name: String): String = "The $name Deep Dive is no longer running."

/** The failed report entry's button says what it does: open the stored report again (principle 11). */
private const val OPEN_REPORT_AGAIN = "Open the Deep Dive again"

private const val NOT_ASKED = "\u0000not-asked"
private const val NONE_HELD = "\u0000none"


@Composable
private fun ShellContentScope.DeepDiveScreenFor(
    report: com.thesis.mobile.model.DeepDiveReportView?,
    isLoading: Boolean,
    errorMessage: String?,
    padding: PaddingValues,
    classic: Boolean,
    onRetry: () -> Unit,
    retryLabel: String? = null,
    ticker: String? = null,
    /** The company and period of a build, for its title. */
    buildName: String? = null,
    building: Boolean,
    jobStatus: String? = null,
    onReadTo: ((Float) -> Unit)? = null
) {
    val symbol = ticker?.trim()?.uppercase()?.ifBlank { null }
    val following = symbol != null && state.watchlist.any { it.equals(symbol, ignoreCase = true) }
    val onFollowChange: ((Boolean) -> Unit)? = symbol?.let { t ->
        { on: Boolean -> actions.onSetFollowing(t, on) }
    }
    DeepDiveScreen(
        report = report,
        isLoading = isLoading,
        errorMessage = errorMessage,
        watchlist = state.watchlist,
        onRetry = onRetry,
        retryLabel = retryLabel,
        reportNoteDraft = state.reportNoteDraft,
        noteUpdatedAt = state.reportNote?.updatedAt,
        isSavingNote = state.isSavingNote,
        convictionTimeline = state.convictionTimeline,
        convictionTimelineError = state.convictionTimelineError,
        oppositeCase = state.oppositeCase,
        oppositeCaseError = state.oppositeCaseError,
        isGeneratingOppositeCase = state.isGeneratingOppositeCase,
        onReportNoteChange = actions::onReportNoteChange,
        onSaveReportNote = actions::onSaveReportNote,
        onGenerateOppositeCase = actions::onGenerateOppositeCase,
        onRefreshConvictionTimeline = actions::onRefreshConviction,
        scenarioResult = state.scenarioResult,
        isRunningScenario = state.isRunningScenario,
        onRunScenario = actions::onRunScenario,
        onSubmitReportFeedback = actions::onSubmitReportFeedback,
        onNotify = actions::onNotify,
        onOpenScenarioStress = { actions.onOpenScenarioStress(symbol) },
        webPage = if (classic) null else DeepDiveWebPageAccess(
            apiBaseUrl = state.apiBaseUrl,
            accessToken = state.tokens?.accessToken,
            reportLoadedFromCache = state.deepDiveLoadedFromCache,
            refreshAccessToken = actions::onRefreshPageToken
        ),
        onBack = { actions.onBack() },
        padding = padding,
        following = following,
        onFollowChange = onFollowChange,
        openingStoredReport = !building,
        building = building,
        ticker = buildName ?: symbol,
        jobStatus = jobStatus,
        // While a stored report opens, its skeleton sits under the same ReportTopBar the host draws next (the shell
        // shows no bar then, topBarFor), so the open crossfades under one chrome.
        reportBar = if (!building && symbol != null) {
            ReportOpeningBar(
                ticker = symbol,
                onBack = { actions.onBack() },
                following = following,
                onFollowChange = onFollowChange
            )
        } else {
            null
        },
        host = ReportHostExtras(
            isFollowing = following,
            onFollowChange = onFollowChange,
            watchlist = state.watchlist,
            reportHistory = state.reportHistory,
            notesTrail = symbol?.let { state.notesTrails[it] }.orEmpty(),
            noteLinks = symbol?.let { noteLinkTools() },
            onCompareNames = ::openCompare,
            onCompareReports = actions::onOpenCompareReports,
            onReadTo = onReadTo
        )
    )
}

/**
 * The window bounds a row captured just before its tap ran the open callback (rows hand them over first, then
 * open): the open takes them, once, for the container transform (4.5). A tap with none moves on the shared axis.
 */
internal class RowBounds {
    private var bounds: Rect? = null

    fun capture(bounds: Rect) {
        this.bounds = bounds
    }

    fun take(): Rect? = bounds.also { bounds = null }
}
