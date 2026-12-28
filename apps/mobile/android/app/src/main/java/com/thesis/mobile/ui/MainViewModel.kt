package com.thesis.mobile.ui

import android.app.Activity
import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.biometric.BiometricManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.google.firebase.messaging.FirebaseMessaging
import com.thesis.mobile.data.BlockStoreBackup
import com.thesis.mobile.data.DeviceIdentity
import com.thesis.mobile.data.IdentityServer
import com.thesis.mobile.data.PaymentResult
import com.thesis.mobile.data.PlayBilling
import com.thesis.mobile.data.SessionStore
import com.thesis.mobile.data.SessionTokens
import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.ComparePeriods
import com.thesis.mobile.model.ComparePick
import com.thesis.mobile.model.CompareReportsState
import com.thesis.mobile.model.DcfCompany
import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.model.HoldingView
import com.thesis.mobile.model.HoldingsImportResultView
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.StoriesParser
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.model.companyNoteTicker
import com.thesis.mobile.model.NotificationPreferenceView
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.model.PulseReportView
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.RecoveryCode
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportPeriod
import com.thesis.mobile.model.tickerKey
import com.thesis.mobile.model.ReportNoteView
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.model.ScenarioOverridesView
import com.thesis.mobile.model.ScenarioStressSetup
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.SnapshotPoint
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.model.compareNamesReportId
import com.thesis.mobile.model.newestDeepDive
import com.thesis.mobile.model.ownedPeriods
import com.thesis.mobile.model.searchLocal
import com.thesis.mobile.model.snapshotDeltaSince
import com.thesis.mobile.model.toReportSummary
import com.thesis.mobile.network.AppVersionGate
import com.thesis.mobile.network.ProductApiClient
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.observability.MobileTelemetry
import com.thesis.mobile.offline.OfflineCacheStore
import com.thesis.mobile.offline.PrefetchScheduler
import com.thesis.mobile.offline.TodayStore
import com.thesis.mobile.offline.UnsentNotesStore
import com.thesis.mobile.push.DateReminders
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.navigation.DeepLinkRouter
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.navigation.LaunchTarget
import com.thesis.mobile.ui.navigation.NavRoute
import com.thesis.mobile.ui.navigation.RouteAction
import com.thesis.mobile.ui.navigation.ShellTab
import com.thesis.mobile.ui.screens.AddFailure
import com.thesis.mobile.ui.screens.CompanyListCsv
import com.thesis.mobile.ui.screens.DAILY_RANGE_MAX
import com.thesis.mobile.ui.screens.MacroStressModels
import com.thesis.mobile.ui.screens.RemoveFailure
import com.thesis.mobile.ui.screens.deepDivesOf
import com.thesis.mobile.ui.screens.deepDivesToFollow
import com.thesis.mobile.ui.screens.openNoteKeys
import com.thesis.mobile.ui.screens.stressCompanies
import com.thesis.mobile.ui.shell.AppNavigator
import com.thesis.mobile.ui.shell.AppearancePrefs
import com.thesis.mobile.ui.shell.CompanyAutopsyKeeper
import com.thesis.mobile.ui.shell.CompanyChecksKeeper
import com.thesis.mobile.ui.shell.CompanyMarketKeeper
import com.thesis.mobile.ui.shell.DeepDiveCheckout
import com.thesis.mobile.ui.shell.DeepDiveKey
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.DeepDiveStartDecision
import com.thesis.mobile.ui.shell.NavEntry
import com.thesis.mobile.ui.shell.NavigatorStateStore
import com.thesis.mobile.ui.shell.NoteKeeper
import com.thesis.mobile.ui.shell.NoteTooLong
import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.PAYMENT_REQUIRED
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.shell.PlayPurchase
import com.thesis.mobile.ui.shell.RefusedNote
import com.thesis.mobile.ui.shell.RestoreTry
import com.thesis.mobile.ui.shell.RestoredPurchase
import com.thesis.mobile.ui.shell.ServerNote
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.shell.ShellActions
import com.thesis.mobile.ui.shell.TabFreshness
import com.thesis.mobile.ui.shell.WouldPay
import com.thesis.mobile.ui.shell.WouldPayAnswer
import com.thesis.mobile.ui.shell.WouldPayAsk
import com.thesis.mobile.ui.shell.after
import com.thesis.mobile.ui.shell.codeStop
import com.thesis.mobile.ui.shell.WhatChangedKeeper
import com.thesis.mobile.ui.shell.decideDeepDiveStart
import com.thesis.mobile.ui.shell.dive
import com.thesis.mobile.ui.shell.isPassing
import com.thesis.mobile.ui.shell.pulseEntryNeedsLoad
import com.thesis.mobile.ui.shell.setupRetryWait
import com.thesis.mobile.ui.shell.stillForSale
import com.thesis.mobile.ui.shell.untilAnswered
import com.thesis.mobile.ui.shell.withUnsent
import com.thesis.mobile.ui.theme.GlobeTokens
import com.thesis.mobile.ui.today.TodayGuess
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.TodayRecord
import com.thesis.mobile.ui.today.TodayReminders
import com.thesis.mobile.ui.today.keepSeen
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONObject
import java.io.IOException
import java.net.URI
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.currentCoroutineContext

data class PulsePdfDownload(
    val bytes: ByteArray,
    val filename: String
)

/**
 * The app's single ViewModel. It owns the [navigator] (back stacks, persisted in [savedStateHandle] so rotation
 * and the nightly dark-mode switch keep them) and implements [ShellActions]: each user intent moves the stack
 * and loads the data it needs (DESIGN-DIRECTION 4.5, 5.5).
 */
class MainViewModel(
    application: Application,
    savedStateHandle: SavedStateHandle
) : AndroidViewModel(application), ShellActions {
    private val sessionStore = SessionStore(application.applicationContext)

    /** Back stacks for the four tabs and the modal stack. `ThesisShell` renders it; only this class mutates it. */
    val navigator = AppNavigator(SavedStateNavigatorStore(savedStateHandle))
    private val client = ProductApiClient()
    private val cacheStore = OfflineCacheStore.getInstance(application.applicationContext)
    private val telemetry = MobileTelemetry()
    private val installationDistinctId = sessionStore.getInstallationId()

    var state: UiState = UiState(
        showWelcome = !sessionStore.hasSeenWelcome(),
        apiBaseUrl = sessionStore.loadApiBaseUrl(),
        notificationsEnabled = sessionStore.areNotificationsEnabled(),
        biometricSupported = isBiometricSupported(application),
        biometricLockEnabled = sessionStore.isBiometricLockEnabled(),
        tokens = sessionStore.loadTokens(),
        appearance = sessionStore.loadAppearance(),
        lastInboxVisitAtMs = sessionStore.getLastInboxVisitAtMs(),
        lastNamesVisitAtMs = sessionStore.getLastNamesVisitAtMs(),
        recentSearches = sessionStore.getRecentSearches()
    )
        private set

    /** When each tab's data last loaded; a tab switch skips data younger than 5 minutes (5.5), a failed load clears it. */
    private val tabFreshness = TabFreshness()

    // Refresh flags: a generation number per single-flight refresh, a counter for parallel ones, so a cancelled
    // older request can never clear the flag of the newer one.
    private var pulseGeneration = 0
    private var macroGeneration = 0
    private var boardInFlight = 0
    private var inboxInFlight = 0
    private var historyInFlight = 0
    private var reportOpenGeneration = 0
    /** When the person opened the reports that have not loaded yet, by id: loading one again is still that open. */
    private val openedByPerson = mutableMapOf<String, Long>()
    /** Companies the app already tried to put on Companies because of their Deep Dive ([followDeepDives]), by `tickerKey`. */
    private val deepDiveFollowTried = mutableSetOf<String>()
    private var deepDiveFollowJob: Job? = null
    private var searchJob: Job? = null
    private var scoresJob: Job? = null
    private var summaryRefetchJob: Job? = null
    /** Reads the notes on Deep Dives this phone has not read ([syncReportNotes]), and the ones already asked for. */
    private var reportNotesJob: Job? = null
    private val reportNotesAsked = mutableSetOf<String>()

    /** Report ids whose summary read failed this session; not fetched again on every history refresh. */
    private val summaryRefetchFailed = mutableSetOf<String>()

    /** Key numbers and filings by ticker, read this session; a page opened again shows them while they refresh. */
    private val companyFacts = mutableMapOf<String, CompanyFactsView>()
    private val comparePeriodsLoading = mutableSetOf<String>()
    private val companyLoads = mutableMapOf<String, CompanyLoad>()

    /** The person's own checks on each company. */
    private val checks = CompanyChecksKeeper(
        scope = viewModelScope,
        read = { symbol ->
            authorized { client.getCompanyChecks(state.apiBaseUrl, requireTokens().accessToken, symbol) }
        },
        write = { symbol, list ->
            authorized { client.saveCompanyChecks(state.apiBaseUrl, requireTokens().accessToken, symbol, list) }
        },
        onChange = ::publishChecks,
        onLost = { symbol, change -> publish(state.copy(message = ChecksCopy.notSaved(symbol, change))) }
    )

    /** Share prices and boss trades of each company. */
    private val market = CompanyMarketKeeper(
        scope = viewModelScope,
        readPrices = { symbol ->
            // No prices is an answer too, so not through [authorized].
            var answer: CompanyPricesView? = null
            runAuthorizedWithRefresh {
                answer = client.getCompanyPrices(state.apiBaseUrl, requireTokens().accessToken, symbol)
            }?.let { throw it }
            answer
        },
        readInsiders = { symbol ->
            authorized { client.getCompanyInsiders(state.apiBaseUrl, requireTokens().accessToken, symbol) }
        },
        readBeforeBuy = { symbol ->
            var answer: BeforeYouBuyView? = null
            runAuthorizedWithRefresh {
                answer = client.getBeforeYouBuy(state.apiBaseUrl, requireTokens().accessToken, symbol)
            }?.let { throw it }
            answer
        },
        onChange = ::publishMarket
    )

    /** What changed since the person's last Deep Dive of each company (D35). */
    private val whatChanged = WhatChangedKeeper(
        scope = viewModelScope,
        read = { symbol ->
            // Nothing newer is an answer too, so not through [authorized].
            var answer: WhatChangedView? = null
            runAuthorizedWithRefresh {
                answer = client.getWhatChanged(state.apiBaseUrl, requireTokens().accessToken, symbol)
            }?.let { throw it }
            answer
        },
        readPrice = { product -> playBilling.price(product) },
        onChange = ::publishMarket
    )

    /** "What happened since I bought?" of the company that is open. */
    private val autopsies = CompanyAutopsyKeeper(
        scope = viewModelScope,
        read = { symbol, day -> authorized { client.getCompanyAutopsy(state.apiBaseUrl, requireTokens().accessToken, symbol, day) } },
        write = { symbol, draft, replaces ->
            authorized { client.savePurchase(state.apiBaseUrl, requireTokens().accessToken, symbol, draft, replaces) }
        },
        delete = { symbol, day -> authorized { client.deletePurchase(state.apiBaseUrl, requireTokens().accessToken, symbol, day) } },
        askStory = { symbol, day -> authorized { client.askAutopsyStory(state.apiBaseUrl, requireTokens().accessToken, symbol, day) } },
        words = ::toMessage,
        onChange = { page -> publish(state.copy(autopsy = page)) }
    )

    /** Companies whose note could not be read and is not on this phone either: no editor until it is. */
    private val companyNotesUnread = mutableSetOf<String>()
    private var tickerSuggestJob: Job? = null

    /** The notes as saved, by company and all together; what still waits in [noteKeeper] is shown over them ([publishNotes]). */
    private val savedTrails = mutableMapOf<String, List<NoteTrailEntry>>()
    private var savedNotes: List<NoteTrailEntry> = emptyList()
    /** The person was told that a note waits on this phone; said again only after one was saved. */
    private var toldNoteWaits = false

    /** Every note goes through here: it keeps the words on this phone until the server has them. */
    private val noteKeeper = NoteKeeper(
        scope = viewModelScope,
        shelf = UnsentNotesStore(application),
        read = ::readServerNote,
        write = { key, text, base ->
            val company = companyNoteTicker(key)
            authorized {
                val token = requireTokens().accessToken
                if (company != null) {
                    client.saveCompanyNote(state.apiBaseUrl, token, company, text, base).let { ServerNote(it.text, it.updatedAt) }
                } else {
                    client.saveReportNote(state.apiBaseUrl, token, key, text, base).let { ServerNote(it.content, it.updatedAt) }
                }
            }
        },
        onChange = ::publishNotes,
        onSaved = ::onNoteSaved,
        onReplaced = { key, text, joined ->
            if (state.deepDiveReport?.reportId == key) publish(state.copy(reportNoteDraft = text))
            publish(state.copy(message = if (joined) OfflineCopy.NOTE_BOTH_KEPT else OfflineCopy.NOTE_NEWER))
        },
        onRead = { key, note ->
            // First: once something is typed here, the box is ahead of this note.
            if (state.deepDiveReport?.reportId == key) publish(state.copy(reportNoteDraft = note.text))
            showNote(key, noteTicker(key), note)
        }
    )

    private var observer: ((UiState) -> Unit)? = null

    // No accounts (DECISIONS D8): this phone's hidden ID and its recovery code. Declared before init, which signs in.
    private val identity = DeviceIdentity(
        store = sessionStore,
        backup = BlockStoreBackup(application),
        server = object : IdentityServer {
            override suspend fun deviceSession(code: String, create: Boolean) =
                client.deviceSession(state.apiBaseUrl, code, create)
            override suspend fun linkDevice(accessToken: String, code: String) =
                client.linkDevice(state.apiBaseUrl, accessToken, code)
            override suspend fun refresh(refreshToken: String) = client.refresh(state.apiBaseUrl, refreshToken)
        }
    )
    private var identityJob: Job? = null
    private var setupRetryJob: Job? = null
    private var setupTries = 0
    private val sessionTokens = SessionTokens(
        identity = identity,
        held = { state.tokens },
        keep = { tokens ->
            sessionStore.saveTokens(tokens)
            publish(state.copy(tokens = tokens))
            refreshNotificationPreferences()
        }
    )

    // Deep Dive resume (rebuild M2, DECISIONS.md D3): the in-flight job id survives the screen closing,
    // so polling picks up again when the app reopens. Kept in this file's own small preferences file.
    private val deepDiveResumePrefs = application.applicationContext
        .getSharedPreferences(DEEP_DIVE_RESUME_PREFS, Context.MODE_PRIVATE)
    private var deepDivePoll: Job? = null
    // The job the app follows (one build at a time, decideDeepDiveStart). A poll that is not for this job (an older
    // one still winding down) never publishes the build state or clears the resume prefs of the current one.
    private var activeDeepDiveJobId: String? = null

    // Buying a Deep Dive (DECISIONS D9). Google Play is not contacted before the server asks for a payment, or while a
    // payment this phone started may still be waiting (kept in its own preferences: it outlives the app and the ID).
    private val purchasePrefs = application.applicationContext
        .getSharedPreferences(PURCHASE_PREFS, Context.MODE_PRIVATE)
    private val playBilling by lazy { PlayBilling(application, ::isDeviceOnline) { deliverWaitingPurchases() } }
    private val checkout by lazy {
        DeepDiveCheckout(playBilling, { dive, token, product ->
            var paid = false
            runAuthorizedWithRefresh {
                paid = client.recordDeepDivePurchase(state.apiBaseUrl, requireTokens().accessToken, dive, token, product)
            }?.let { throw it }
            paid
        })
    }
    private var offerJob: Job? = null
    private var periodsJob: Job? = null
    private var isBuying = false
    private var wouldPayJob: Job? = null

    // Only one Pulse / macro stress refresh runs at a time: a newer refresh cancels the older one, so a
    // slow or stuck older request can no longer finish late and replace fresh data with the saved copy.
    private var pulseRefreshJob: Job? = null
    private var pulseRememberRequested = false
    // The day the shared Pulse was last asked for (null = the latest issue). A restored Pulse(date) entry compares
    // its date with this (onEnsurePulse) and asks for its day again when the latest replaced it; an undated entry (and
    // Today, refreshTab) asks for the latest again when a past day replaced it.
    private var pulseRequestedDate: String? = null
    private var macroStressRefreshJob: Job? = null
    private var todayJob: Job? = null
    private var todayGeneration = 0
    private var storiesJob: Job? = null
    private val todayStore by lazy { TodayStore(getApplication<Application>()) }
    private var todayRecord = TodayRecord()

    /** A connection came back: what waited for it goes on by itself. */
    private val connection = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) = client.forgetConnections()

        override fun onAvailable(network: Network) {
            client.forgetConnections()
            viewModelScope.launch { onConnected() }
        }
    }

    init {
        runCatching { application.getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(connection) }
        val tokens = state.tokens
        when {
            tokens != null && identity.needsLink -> viewModelScope.launch {
                // An email account from an older version of the app becomes this phone's ID, before anything loads
                // with its old tokens. No connection: the old session still works, and the next start tries again.
                val linked = runCatchingNonCancellation { identity.linkOldAccount(tokens) }.getOrDefault(tokens)
                startSession(linked)
            }
            tokens != null -> startSession(tokens)
            sessionStore.hasSeenWelcome() -> ensureIdentity()
        }
    }

    override fun onCleared() {
        runCatching { getApplication<Application>().getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(connection) }
        super.onCleared()
    }

    private fun onConnected() {
        if (state.tokens != null) noteKeeper.sendAll() else if (state.setup is SetupState.Failed) ensureIdentity()
    }

    /**
     * Gets this phone its session when it has none: at start, after the welcome pages, from Setup's button. Setup
     * shows meanwhile, and says so when it did not work. When too many phones start at once it tries again by itself.
     */
    fun ensureIdentity() {
        if (state.tokens != null || identityJob?.isActive == true) return
        setupRetryJob?.cancel()
        publish(state.copy(setup = SetupState.Working))
        identityJob = viewModelScope.launch {
            runCatchingNonCancellation { identity.signIn(onGone = { clearLocalSession(AppMessages.SESSION_EXPIRED) }) }
                .onSuccess { tokens ->
                    setupTries = 0
                    startSession(tokens)
                    trackEvent("device_session_started")
                }
                .onFailure { error ->
                    val why = toMessage(error)
                    val wait = setupRetryWait(error, setupTries++)
                    publish(state.copy(setup = SetupState.Failed(if (wait != null) OfflineCopy.setupTriesAgain(why) else why)))
                    if (wait != null) setupRetryJob = viewModelScope.launch {
                        delay(wait)
                        setupRetryJob = null
                        if (state.setup is SetupState.Failed) ensureIdentity()
                    }
                }
        }
    }

    /** Saves [tokens] and loads the whole app with them. [replaceBackup]: the person typed this code themselves. */
    private fun startSession(tokens: AuthTokens, replaceBackup: Boolean = false) {
        todayRecord = todayStore.loadRecord().come(Instant.now())
        sessionStore.saveTokens(tokens)
        sessionStore.setHasSeenWelcome(true)
        publish(
            state.copy(
                showWelcome = false,
                tokens = tokens,
                recoveryCode = identity.code,
                lastViewedReport = sessionStore.getLastViewedReport(),
                reportOpenedAtMs = sessionStore.getReportOpens(),
                researchSettings = sessionStore.getResearchSettings(),
                mayAskWouldPay = sessionStore.mayAskWouldPay(),
                today = todayStore.loadPage(),
                todayReminders = TodayReminders.shown(todayStore.loadReminders(), LocalDate.now()),
                todayMemory = todayRecord.memory,
                stories = todayStore.loadStories(),
                storiesSeen = todayStore.loadStoriesSeen(),
                // The phone's own copies until the server answers: without a connection they are the way to what is saved.
                watchlist = state.watchlist.ifEmpty { todayStore.loadCompanies() },
                reportHistory = state.reportHistory.ifEmpty { todayStore.loadReports() },
                pulseError = null,
                deepDiveError = null
            )
        )
        allNotes()
        viewModelScope.launch { publishSavedSummaries() }
        noteKeeper.sendAll()
        PrefetchScheduler.schedule(getApplication<Application>().applicationContext)
        // Marked before the loads start, so a load that fails at once still clears its tab's mark.
        markAllTabsFetched()
        refreshFeatureFlags()
        refreshUserProfile()
        refreshNotificationPreferences()
        refreshToday()
        refreshPulse()
        refreshMacroStress()
        refreshAlertLedger()
        refreshMonitorSnapshots()
        refreshReportHistory()
        refreshWatchlist()
        refreshScenarioStressTemplates()
        // You restored on the modal stack after process death (AppNavigator.restore): its Monthly review loads here.
        if (navigator.modalStack.any { it.destination.isYouEntry() }) refreshConvictionInsights()
        viewModelScope.launch { syncPushToken() }
        viewModelScope.launch {
            val backedUp = identity.backUp(replaceBackup)
            publish(state.copy(recoveryCodeBackedUp = backedUp))
            if (identity.earlierCode != null) offerEarlierCode()
        }
        resumeDeepDiveIfRunning()
        deliverWaitingPurchases()
    }

    /**
     * The backup answered too late at the first open, so this phone made a new ID although it had one before. Offered
     * only while nothing is here yet, as the notes of this ID would be left behind, and [EARLIER_CODE_OFFERS] times.
     */
    private suspend fun offerEarlierCode() {
        if (sessionStore.earlierCodeOffers >= EARLIER_CODE_OFFERS) return
        repeat(EARLIER_CODE_WAIT_S) { if (!state.watchlistLoaded || !state.reportHistoryLoaded) delay(1_000L) }
        if (!state.isEmptyPhone) return
        sessionStore.earlierCodeOffers += 1
        val offer = MessageAction.UseEarlierCode()
        publish(state.copy(message = offer.message, messageAction = offer))
    }

    override fun onSendMessage(text: String, onResult: (error: String?) -> Unit) {
        val message = text.trim().take(AccountCopy.REPORT_PROBLEM_MAX)
        if (message.isEmpty()) {
            onResult(AppMessages.UNEXPECTED)
            return
        }
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                client.sendAppMessage(state.apiBaseUrl, requireTokens().accessToken, message)
            }
            if (error == null) {
                publish(state.copy(message = AccountCopy.REPORT_PROBLEM_SENT))
                onResult(null)
            } else {
                onResult(toMessage(error))
            }
        }
    }

    override fun onUseRecoveryCode(typed: String, onResult: (error: String?) -> Unit) = useCode(typed, emptyList(), onResult)

    override fun onUseRecoveryCodeAnyway(typed: String, onResult: (error: String?) -> Unit) =
        useCode(typed, state.codeLeavesNotes, onResult)

    /** [shown]: notes that can't be saved, whose text the person has seen and leaves behind. */
    private fun useCode(typed: String, shown: List<RefusedNote>, onResult: (error: String?) -> Unit) {
        val code = RecoveryCode.normalize(typed)
        if (code == null) {
            onResult(AccountCopy.CODE_INCOMPLETE)
            return
        }
        if (code == state.recoveryCode) {
            onResult(null)
            return
        }
        viewModelScope.launch {
            // Notes that wait here belong to the ID this phone leaves: they are sent first, or the person is told.
            noteKeeper.unsent.keys.toList().forEach { noteKeeper.send(it) }
            val stop = codeStop(noteKeeper.unsent.values, noteKeeper.refused, shown)
            publish(state.copy(codeLeavesNotes = stop?.notes.orEmpty()))
            if (stop != null) {
                onResult(stop.message)
                return@launch
            }
            val old = state.tokens
            val self = currentCoroutineContext()[Job]
            runCatchingNonCancellation {
                sessionTokens.switchTo(code) {
                    // Loads still running would bring the old names back after the clear.
                    viewModelScope.coroutineContext[Job]?.children?.forEach { if (it !== self) it.cancel() }
                    // Nor may a check of the old ID be saved under the new one.
                    checks.clear()
                    autopsies.clear()
                    whatChanged.clear()
                }
            }
                .onSuccess { tokens ->
                    // The names and notes left behind must not send this phone alerts any more.
                    if (old != null) runCatchingNonCancellation { unregisterPush(old) }
                    onResult(null)
                    clearLocalSession(message = null)
                    startSession(tokens, replaceBackup = true)
                    publish(state.copy(message = AppMessages.CODE_IN_USE_NOW))
                }
                .onFailure { error -> onResult(toMessage(error)) }
        }
    }

    private suspend fun unregisterPush(tokens: AuthTokens) {
        client.updateDeviceToken(state.apiBaseUrl, tokens.accessToken, null, sessionStore.getInstallationId())
    }

    /**
     * After a full load (startSession) the first tab switches do not fetch the same data again. A load that fails
     * clears the marks of the tabs it feeds (TabFreshness.invalidate), so an offline start is retried on the next switch.
     */
    private fun markAllTabsFetched() = tabFreshness.markAll(System.currentTimeMillis())

    fun observe(listener: (UiState) -> Unit) {
        observer = listener
        listener(state)
    }

    fun clearMessage() {
        publish(state.copy(message = null, messageAction = null))
    }

    fun notifyUser(message: String) {
        publish(state.copy(message = message))
        if (message.startsWith("Export generated", ignoreCase = true)) {
            trackEvent("export_generated")
        }
    }

    fun completeWelcome() {
        sessionStore.setHasSeenWelcome(true)
        publish(state.copy(showWelcome = false))
        ensureIdentity()
    }

    fun openPulseFromNotification(reportDate: String? = null) {
        if (!reportDate.isNullOrBlank()) {
            loadPulseByDate(reportDate, rememberAsLastViewed = true)
        } else {
            refreshPulse(rememberAsLastViewed = true)
        }
    }

    /**
     * Loads [tab]'s data. A tab switch passes [force] = false: data younger than five minutes is kept and older
     * data refreshes in the background (the screen shows what it has; no spinner replaces it).
     * [skipPulse]: the caller loads the Pulse itself (a route with [RouteAction.OpenPulse]), so the latest issue
     * is not fetched here only to be cancelled.
     */
    private fun refreshTab(tab: ShellTab, force: Boolean, skipPulse: Boolean = false) {
        if (!tabFreshness.claim(tab, System.currentTimeMillis(), force)) {
            // Fresh, but a past Pulse opened on another tab (Research history) holds the shared Pulse: Today's brief
            // shows the latest issue again. A dated Pulse entry on Today's top asks for its own day (onEnsurePulse).
            val topPulseDate = (navigator.tabTop.destination as? Destination.Pulse)?.date
            if (tab == ShellTab.Today && !skipPulse && topPulseDate == null &&
                pulseEntryNeedsLoad(null, pulseRequestedDate)
            ) {
                refreshPulse()
            }
            return
        }
        when (tab) {
            ShellTab.Today -> {
                refreshToday()
                if (!skipPulse) refreshPulse()
                refreshMacroStress()
                refreshMonitorSnapshots()
                refreshAlertLedger()
            }
            ShellTab.Names -> {
                refreshWatchlist()
                refreshAlertLedger()
            }
            ShellTab.Research -> {
                refreshReportHistory()
                state.deepDiveReport?.let { refreshConvictionForReport(it) }
                maybeRefreshScenarioStressTemplates()
            }
            ShellTab.Inbox -> refreshAlertLedger()
        }
    }

    private fun refreshYou() {
        refreshWatchlist()
        refreshUserProfile()
        refreshNotificationPreferences()
        refreshConvictionInsights()
    }

    fun updateApiBaseUrl(newUrl: String) {
        val normalized = normalizeApiBaseUrl(newUrl)
        if (normalized == null) {
            val invalid = "Enter one valid Product API URL, for example http://192.168.1.114:3001"
            publish(state.copy(message = invalid))
            return
        }

        sessionStore.saveApiBaseUrl(normalized)
        publish(
            state.copy(
                apiBaseUrl = normalized,
                message = AppMessages.API_SAVED
            )
        )
    }

    fun setNotificationsEnabled(enabled: Boolean) {
        sessionStore.saveNotificationsEnabled(enabled)
        publish(state.copy(notificationsEnabled = enabled))
        trackEvent(
            if (enabled) "notifications_enabled_global" else "notifications_disabled_global",
            mapOf("enabled" to enabled)
        )
        viewModelScope.launch {
            syncPushToken()
        }
    }

    fun trackPushDeepLinkLanded(
        targetTab: String,
        notificationType: String?,
        ticker: String?,
        alertId: String? = null,
        warRoomId: String? = null,
        scenarioId: String? = null,
        scenarioRunId: String? = null
    ) {
        trackEvent(
            "push_deep_link_landed",
            mapOf(
                "target_tab" to targetTab,
                "notification_type" to notificationType,
                "ticker" to ticker,
                "alert_id" to alertId,
                "war_room_id" to warRoomId,
                "scenario_id" to scenarioId,
                "scenario_run_id" to scenarioRunId
            )
        )
    }

    fun setBiometricLockEnabled(enabled: Boolean) {
        if (enabled && !state.biometricSupported) {
            publish(state.copy(message = AppMessages.BIOMETRIC_UNAVAILABLE))
            return
        }

        sessionStore.saveBiometricLockEnabled(enabled)
        publish(
            state.copy(
                biometricLockEnabled = enabled,
            )
        )
        trackEvent("biometric_lock_toggled", mapOf("enabled" to enabled))
    }

    fun setNotificationPreference(notificationType: String, enabled: Boolean, announce: Boolean = true) {
        val normalizedType = notificationType.trim()
        if (normalizedType.isBlank()) {
            return
        }

        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val preferences = client.updateNotificationPreference(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedType,
                    enabled
                )
                publish(
                    state.copy(
                        notificationPreferences = mergeNotificationPreferences(preferences),
                        notificationPreferencesLoaded = true,
                        // The Inbox confirms its own "turn off" with its snackbar (one message per action, 5.21).
                        message = if (announce) AppMessages.NOTIFICATIONS_SAVED else state.message
                    )
                )
                trackEvent(
                    if (enabled) "notification_family_enabled" else "notification_family_muted",
                    mapOf("notification_type" to normalizedType, "enabled" to enabled)
                )
            }

            if (error != null) {
                publish(state.copy(message = toMessage(error)))
            }
        }
    }

    /** You > "Delete my data": the server deletes everything, then this phone forgets it and its code. */
    fun deleteAccount(onError: (String) -> Unit) {
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                client.deleteAccount(state.apiBaseUrl, requireTokens().accessToken)
            }
            if (error != null) {
                onError(toMessage(error))
                return@launch
            }
            identity.forget()
            // Setup says it is done and waits: a new ID is made only when the person starts again. Closing the app
            // here shows the welcome pages next time, as on a new phone.
            sessionStore.setHasSeenWelcome(false)
            clearLocalSession(message = null)
            publish(state.copy(showWelcome = false, setup = SetupState.Deleted))
        }
    }

    /**
     * The in-app Deep Dive page answered 401: the WebView cannot refresh the token, so the app does it
     * here and calls back with the new access token, or null when the refresh did not work (the page
     * then falls back to the native screen; a later API call handles an ended session as before).
     */
    fun refreshAccessTokenForPage(onResult: (String?) -> Unit) {
        viewModelScope.launch {
            val refreshed = runCatchingNonCancellation { tryRefreshToken() }.getOrDefault(false)
            onResult(if (refreshed) state.tokens?.accessToken else null)
        }
    }

    fun updateReportNoteDraft(content: String) {
        publish(state.copy(reportNoteDraft = content))
        val report = state.deepDiveReport ?: return
        val kept = noteKeeper.keep(report.reportId, content, report.ticker)
        // Another phone's words that this text does not have yet were put back.
        if (kept != content) publish(state.copy(reportNoteDraft = kept))
    }

    fun saveReportNote() {
        val report = state.deepDiveReport
        if (report == null) {
            publish(state.copy(message = AppMessages.OPEN_REPORT_FOR_NOTE))
            return
        }

        viewModelScope.launch {
            // The message stays: autosave runs on every pause in typing, and clearing it would cancel a snackbar on
            // screen (a Deep Dive ready with its Open, an error) while the reader writes.
            publish(state.copy(isSavingNote = true))
            // No snackbar: the report host's NoteBlock footer says Saving / Saved / Try again (5.13 item 4).
            val text = state.reportNoteDraft
            if (saveNoteFor(report.reportId, text)) {
                trackEvent(
                    "deep_dive_note_saved",
                    mapOf("report_id" to report.reportId, "content_length" to text.trim().length)
                )
            }
            publish(state.copy(isSavingNote = false))
        }
    }

    fun submitReportFeedback(code: String, message: String = "") {
        val report = state.deepDiveReport
        if (report == null) {
            publish(state.copy(message = AppMessages.OPEN_REPORT_FOR_FEEDBACK))
            return
        }

        viewModelScope.launch {
            publish(state.copy(message = null))
            val error = runAuthorizedWithRefresh {
                val feedbackId = client.submitReportFeedback(
                    baseUrl = state.apiBaseUrl,
                    accessToken = requireTokens().accessToken,
                    reportId = report.reportId,
                    ticker = report.ticker,
                    code = code,
                    sourceSurface = "deep_dive_report",
                    message = message.ifBlank { null },
                    severity = if (code == "bug_report") "high" else "normal"
                )
                trackEvent(
                    "report_feedback_submitted",
                    mapOf(
                        "feedback_id" to feedbackId,
                        "report_id" to report.reportId,
                        "ticker" to report.ticker,
                        "code" to code
                    )
                )
                trackEvent(
                    "trust_feedback_submitted",
                    mapOf(
                        "report_id" to report.reportId,
                        "code" to code
                    )
                )
                publish(state.copy(message = AppMessages.FEEDBACK_SENT))
            }

            if (error != null) {
                publish(state.copy(message = toMessage(error)))
            }
        }
    }

    fun submitAlertFeedback(alertId: String, feedback: String) {
        val normalizedId = alertId.trim()
        val normalizedFeedback = feedback.trim()
        if (normalizedId.isBlank() || normalizedFeedback.isBlank()) {
            return
        }

        viewModelScope.launch {
            publish(state.copy(message = null))
            val error = runAuthorizedWithRefresh {
                val updated = client.submitAlertFeedback(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedId,
                    normalizedFeedback
                )
                publish(
                    state.copy(
                        alertLedger = replaceAlertLedgerItem(updated),
                        inboxError = null,
                        message = AppMessages.ALERT_FEEDBACK_SAVED
                    )
                )
                trackEvent(
                    "alert_feedback_submitted",
                    mapOf(
                        "alert_id" to normalizedId,
                        "feedback" to normalizedFeedback,
                        "notification_type" to updated.notificationType
                    )
                )
            }

            if (error != null) {
                publish(state.copy(message = toMessage(error), inboxError = toMessage(error), inboxErrorSeq = state.inboxErrorSeq + 1))
            }
        }
    }

    fun muteAlert(alertId: String) {
        val normalizedId = alertId.trim()
        if (normalizedId.isBlank()) {
            return
        }

        viewModelScope.launch {
            publish(state.copy(message = null))
            val error = runAuthorizedWithRefresh {
                val updated = client.muteAlert(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedId
                )
                // No success snackbar: the Inbox already said "Alerts like this are quiet for 24 hours" with Undo, and
                // calls this only once that snackbar went without Undo (5.21, one message per action).
                // The type is quiet for 24 hours on the server. Apply it here too, so the Inbox does not depend on the
                // preferences refresh below succeeding (phone test IN-07).
                val quietUntil = java.time.Instant.now().plus(java.time.Duration.ofHours(24)).toString()
                val type = updated.notificationType.trim().lowercase()
                publish(
                    state.copy(
                        alertLedger = replaceAlertLedgerItem(updated),
                        inboxError = null,
                        notificationPreferences = state.notificationPreferences.map {
                            if (it.type.trim().lowercase() == type) it.copy(quietUntil = quietUntil) else it
                        },
                    )
                )
                refreshNotificationPreferences()
                trackEvent(
                    "notification_family_quieted",
                    mapOf(
                        "alert_id" to normalizedId,
                        "notification_type" to updated.notificationType,
                        "quiet_for_hours" to 24
                    )
                )
            }

            if (error != null) {
                publish(state.copy(message = toMessage(error), inboxError = toMessage(error), inboxErrorSeq = state.inboxErrorSeq + 1))
            }
        }
    }

    fun runScenario(
        projectionYears: Int?,
        terminalGrowthRate: Double?,
        wacc: Double?
    ) {
        val report = state.deepDiveReport
        if (report == null) {
            publish(state.copy(message = AppMessages.OPEN_REPORT_FOR_SCENARIO))
            return
        }

        viewModelScope.launch {
            publish(state.copy(isRunningScenario = true, message = null))
            val error = runAuthorizedWithRefresh {
                val scenario = client.runScenario(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    report.reportId,
                    ScenarioOverridesView(
                        projectionYears = projectionYears,
                        terminalGrowthRate = terminalGrowthRate,
                        wacc = wacc
                    )
                )
                publish(
                    state.copy(
                        scenarioResult = scenario,
                    )
                )
                trackEvent(
                    "deep_dive_scenario_run",
                    mapOf(
                        "report_id" to report.reportId,
                        "has_projection_years" to (projectionYears != null),
                        "has_terminal_growth_rate" to (terminalGrowthRate != null),
                        "has_wacc" to (wacc != null)
                    )
                )
                trackEvent(
                    "what_if_requested",
                    mapOf("report_id" to report.reportId)
                )
            }
            if (error != null) {
                publish(state.copy(message = toMessage(error)))
            }
            publish(state.copy(isRunningScenario = false))
        }
    }

    fun selectScenarioStressTemplate(scenarioId: String) {
        val normalized = scenarioId.trim()
        if (normalized.isBlank()) {
            return
        }
        publish(
            state.copy(
                selectedScenarioStressId = normalized,
                scenarioStressRun = null,
                scenarioStressRunError = null
            )
        )
    }

    fun refreshScenarioStressTemplates(force: Boolean = false) {
        if (!force && state.isLoadingScenarioStressTemplates) {
            return
        }

        viewModelScope.launch {
            publish(state.copy(isLoadingScenarioStressTemplates = true, scenarioStressTemplatesError = null))
            val error = runAuthorizedWithRefresh {
                val templates = client.getScenarioStressTemplates(
                    state.apiBaseUrl,
                    requireTokens().accessToken
                ).filter { it.active }
                val selected = when {
                    !state.selectedScenarioStressId.isNullOrBlank() &&
                        templates.any { it.scenarioId == state.selectedScenarioStressId } ->
                        state.selectedScenarioStressId
                    templates.isNotEmpty() -> templates.first().scenarioId
                    else -> null
                }
                publish(
                    state.copy(
                        scenarioStressTemplates = templates,
                        selectedScenarioStressId = selected,
                        scenarioStressTemplatesError = null
                    )
                )
            }
            if (error != null) {
                publish(state.copy(scenarioStressTemplatesError = toMessage(error)))
            }
            publish(state.copy(isLoadingScenarioStressTemplates = false))
        }
    }

    fun runScenarioStress(scenarioId: String? = state.selectedScenarioStressId) {
        val normalizedId = scenarioId?.trim().orEmpty()
        if (normalizedId.isBlank()) {
            publish(state.copy(message = AppMessages.CHOOSE_SCENARIO))
            return
        }

        // The person's own size of the shock and their own companies; neither is sent when they changed nothing.
        val settings = state.researchSettings
        val limits = state.scenarioStressTemplates.firstOrNull { it.scenarioId == normalizedId }?.shock
        val size = settings.shocks[normalizedId]?.takeIf { limits != null && it in limits.min..limits.max }
        // Opened from a company's page, the test runs on that company only and leaves the picked companies alone.
        val only = (navigator.tabTop.destination as? Destination.ScenarioStress)?.ticker?.let(::listOf)
        val setup = ScenarioStressSetup(size ?: limits?.default, only ?: stressCompanies(settings, state.watchlist))

        viewModelScope.launch {
            publish(
                state.copy(
                    isRunningScenarioStress = true,
                    scenarioStressRun = null,
                    scenarioStressRunError = null,
                    message = null
                )
            )
            val error = runAuthorizedWithRefresh {
                val result = client.runScenarioStress(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedId,
                    shock = size,
                    tickers = only ?: settings.stressTickers
                )
                publish(
                    state.copy(
                        selectedScenarioStressId = normalizedId,
                        scenarioStressRun = result.copy(setup = setup),
                        scenarioStressRunError = null,
                    )
                )
                trackEvent(
                    "scenario_stress_run_requested",
                    mapOf(
                        "scenario_id" to normalizedId,
                        "scenario_run_id" to result.run.scenarioRunId,
                        "impacted_names" to result.run.impactedNames,
                        "critical_names" to result.run.criticalNames
                    )
                )
            }
            if (error != null) {
                publish(state.copy(scenarioStressRunError = toMessage(error)))
            }
            publish(state.copy(isRunningScenarioStress = false))
        }
    }

    fun openScenarioStressRun(scenarioRunId: String, scenarioId: String? = null) {
        val normalizedRunId = scenarioRunId.trim()
        if (normalizedRunId.isBlank()) {
            publish(state.copy(message = AppMessages.SCENARIO_RUN_MISSING))
            return
        }
        val normalizedScenarioId = scenarioId?.trim()?.ifBlank { null }

        viewModelScope.launch {
            publish(
                state.copy(
                    isRunningScenarioStress = true,
                    scenarioStressRun = null,
                    scenarioStressRunError = null,
                    message = null
                )
            )
            val error = runAuthorizedWithRefresh {
                val result = client.getScenarioStressRun(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedRunId
                )
                val selected = normalizedScenarioId ?: result.run.scenarioId
                publish(
                    state.copy(
                        selectedScenarioStressId = selected,
                        scenarioStressRun = result,
                        scenarioStressRunError = null,
                    )
                )
                trackEvent(
                    "scenario_stress_run_viewed",
                    mapOf(
                        "scenario_id" to result.run.scenarioId,
                        "scenario_run_id" to result.run.scenarioRunId
                    )
                )
            }
            if (error != null) {
                publish(state.copy(scenarioStressRunError = toMessage(error)))
            }
            publish(state.copy(isRunningScenarioStress = false))
        }
    }

    fun refreshConvictionTimeline(ticker: String? = state.deepDiveReport?.ticker) {
        val normalizedTicker = ticker?.trim()?.uppercase()?.ifBlank { null }
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val timeline = client.getConvictionTimeline(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedTicker,
                    limit = 20
                )
                publish(
                    state.copy(
                        convictionTimeline = timeline,
                        convictionTimelineError = null
                    )
                )
            }
            if (error != null) {
                publish(state.copy(convictionTimelineError = toMessage(error)))
            }
        }
    }

    fun refreshConvictionInsights() {
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val insights = client.getConvictionInsights(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    limit = 5
                )
                publish(
                    state.copy(
                        convictionInsights = insights,
                        convictionInsightsError = null
                    )
                )
            }
            if (error != null) {
                publish(state.copy(convictionInsightsError = toMessage(error)))
            }
        }
    }

    fun refreshOppositeCase(reportId: String? = state.deepDiveReport?.reportId) {
        val normalizedReportId = reportId?.trim().orEmpty()
        if (normalizedReportId.isBlank()) {
            return
        }

        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val opposite = client.getOppositeCase(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedReportId
                )
                publish(
                    state.copy(
                        oppositeCase = opposite,
                        oppositeCaseError = if (opposite == null) {
                            AppMessages.OPPOSITE_CASE_NONE
                        } else {
                            null
                        }
                    )
                )
            }
            if (error != null) {
                publish(state.copy(oppositeCaseError = toMessage(error)))
            }
        }
    }

    fun generateOppositeCase() {
        val report = state.deepDiveReport
        if (report == null) {
            publish(state.copy(message = AppMessages.OPEN_REPORT_FOR_OPPOSITE_CASE))
            return
        }

        viewModelScope.launch {
            publish(state.copy(isGeneratingOppositeCase = true, message = null, oppositeCaseError = null))
            val error = runAuthorizedWithRefresh {
                val opposite = client.createOppositeCase(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    report.reportId
                )
                publish(
                    state.copy(
                        oppositeCase = opposite,
                        oppositeCaseError = null,
                    )
                )
                refreshConvictionTimeline(report.ticker)
                trackEvent(
                    "opposite_case_generated",
                    mapOf(
                        "report_id" to report.reportId,
                        "ticker" to report.ticker,
                        "opposite_case_id" to opposite.oppositeCaseId
                    )
                )
            }
            if (error != null) {
                publish(state.copy(oppositeCaseError = toMessage(error), message = toMessage(error)))
            }
            publish(state.copy(isGeneratingOppositeCase = false))
        }
    }

    fun searchTickers(query: String) {
        withAuthorizedCall {
            val results = client.searchTickers(state.apiBaseUrl, requireTokens().accessToken, query)
            publish(state.copy(tickers = results, tickersQuery = query.trim().uppercase()))
        }
    }

    /**
     * Ticker suggestions for a typed query (Names' add field, the Research field): debounced, quiet (no snackbar),
     * and cleared for an empty query.
     */
    fun suggestTickers(query: String) {
        tickerSuggestJob?.cancel()
        val q = query.trim()
        if (q.isEmpty()) {
            if (state.tickers.isNotEmpty() || state.tickersQuery != null) publish(state.copy(tickers = emptyList(), tickersQuery = null))
            return
        }
        tickerSuggestJob = viewModelScope.launch {
            delay(TICKER_SUGGEST_DEBOUNCE_MS)
            var results = emptyList<TickerSearchItem>()
            val error = runAuthorizedWithRefresh {
                results = client.searchTickers(state.apiBaseUrl, requireTokens().accessToken, q)
            }
            when {
                error == null -> publish(state.copy(tickers = results, tickersQuery = q.uppercase()))
                // The server answers a query no company matches with 404 ticker_not_found: an answer, not a failure.
                // The old suggestions are dropped instead of staying under a query they do not match (T-06).
                error is ProductApiException && error.errorCode == "ticker_not_found" ->
                    publish(state.copy(tickers = emptyList(), tickersQuery = q.uppercase()))
            }
        }
    }

    fun selectTicker(symbol: String) {
        publish(state.copy(selectedTicker = symbol))
    }

    /**
     * [justPaid]: a payment for it was confirmed a moment ago, so it must not be offered for sale again. [askedAgain]: the
     * server is asked a second time, because a payment for this company came in ([askAgain]).
     */
    private fun runDeepDive(dive: DeepDiveKey, justPaid: Boolean = false, askedAgain: Boolean = false) {
        // One build at a time: callers go through startOrShowDeepDive, which shows the running build instead.
        if (state.isDeepDiveRunning) return

        // The entry that shows this build's progress and failure is the DeepDiveRunning of [dive] (ShellDestinations).
        // Marked running before the request goes out, so a second tap in the same frame finds the build running.
        activeDeepDiveJobId = null
        publish(
            state.copy(
                isDeepDiveRunning = true,
                deepDiveBuildTicker = dive.ticker,
                deepDiveBuildPeriod = dive.period,
                deepDiveReport = null,
                deepDiveLoadedFromCache = false,
                reportNote = null,
                reportNoteDraft = "",
                isSavingNote = false,
                convictionTimeline = emptyList(),
                convictionTimelineError = null,
                oppositeCase = null,
                oppositeCaseError = null,
                isGeneratingOppositeCase = false,
                scenarioResult = null,
                isRunningScenario = false,
                deepDiveError = null,
                deepDiveOffer = null,
                jobStatus = "queued"
            )
        )
        var createdJobId: String? = null
        withAuthorizedCall(onError = {
            // Only this build's failure ends the build state (never a newer job's).
            if (activeDeepDiveJobId == null || activeDeepDiveJobId == createdJobId) {
                activeDeepDiveJobId = null
                publish(state.copy(isDeepDiveRunning = false, deepDiveError = state.message))
            }
        }) {
            val job = try {
                client.createDeepDiveJob(state.apiBaseUrl, requireTokens().accessToken, dive)
            } catch (error: ProductApiException) {
                if (error.errorCode != PAYMENT_REQUIRED) throw error
                offerDeepDive(dive, DeepDiveProduct.of(error.product), justPaid, askedAgain)
                return@withAuthorizedCall
            }
            createdJobId = job.jobId
            activeDeepDiveJobId = job.jobId
            publish(state.copy(jobStatus = job.status))
            // A company with a Deep Dive is on Companies, also one removed there before: the person asked for it again.
            onSetResearch(state.researchSettings.with(dive.ticker))
            followQuietly(listOf(dive.ticker))
            trackEvent(
                "deep_dive_requested",
                mapOf(
                    "ticker" to dive.ticker,
                    "job_id" to job.jobId
                )
            )
            trackEvent(
                "deep_dive_started",
                mapOf(
                    "ticker" to dive.ticker,
                    "job_id" to job.jobId
                )
            )
            saveDeepDiveInFlight(job.jobId, dive)
            pollDeepDiveJob(job.jobId)
        }
    }

    // ---- Buying a Deep Dive (DECISIONS D9)

    /** The server wants [dive] paid first: its entry shows the offer instead of a build. */
    private fun offerDeepDive(dive: DeepDiveKey, product: DeepDiveProduct, justPaid: Boolean, askedAgain: Boolean) {
        // Deep Dives cost money now, so whether a person would pay is no question any more.
        endWouldPay()
        publish(state.copy(isDeepDiveRunning = false, jobStatus = null, deepDiveOffer = DeepDiveOffer.of(dive, product = product)))
        trackEvent("deep_dive_offered", mapOf("ticker" to dive.ticker))
        loadOfferPreview(dive)
        if (justPaid) {
            showOffer(DeepDiveOffer.of(dive, OfferStep.Unconfirmed, product = product))
        } else {
            refreshOffer(dive, askedAgain)
        }
    }

    /** The offer sells without it too, so a failure says nothing. */
    private fun loadOfferPreview(dive: DeepDiveKey) {
        if (state.deepDiveOfferPreview?.dive == dive) return
        viewModelScope.launch {
            runAuthorizedWithRefresh {
                val preview = client.getDeepDiveOfferPreview(state.apiBaseUrl, requireTokens().accessToken, dive)
                if (state.deepDiveOffer?.dive == dive) publish(state.copy(deepDiveOfferPreview = preview))
            }
        }
    }

    override fun onRefreshDeepDiveOffer(dive: DeepDiveKey) = refreshOffer(dive, askedAgain = false)

    private fun refreshOffer(dive: DeepDiveKey, askedAgain: Boolean) {
        // The end of that payment refreshes an offer that was opened meanwhile (buyDeepDive).
        if (isBuying) return
        val before = state.deepDiveOffer
        val product = before?.takeIf { it.dive == dive }?.product ?: DeepDiveProduct.Full
        showOffer(DeepDiveOffer.of(dive, product = product))
        offerJob?.cancel()
        offerJob = viewModelScope.launch {
            val offer = try {
                checkout.open(dive, userId(), newestPeriod(dive.ticker), askedAgain, product)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                DeepDiveOffer.of(dive, OfferStep.Unavailable, OfferNotice.Offline, product)
            }
            // A payment found after a new install is followed from here on too.
            if (offer?.step?.isPaymentOpen == true) keepPurchaseWaiting(true)
            when {
                offer == null -> startPaidDeepDive(dive)
                offer.step == OfferStep.Loading -> askAgain(dive)
                // The server may have the payment although its answer never came, and Google then no longer lists it.
                // So the build is asked for again, and only another "payment required" puts the report up for sale.
                offer.step == OfferStep.ForSale && before?.dive == dive && before.step.isPaymentOpen -> {
                    showOffer(before)
                    selectTicker(dive.ticker)
                    runDeepDive(dive)
                }
                else -> showOffer(offer)
            }
        }
    }

    /** The Buy button: Google's payment window over [activity], then the server's confirmation, then the build. */
    fun buyDeepDive(activity: Activity, ticker: String) {
        val offer = state.deepDiveOffer?.takeIf { it.ticker == ticker && it.step == OfferStep.ForSale }?.copy(refusal = null) ?: return
        if (isBuying) return
        isBuying = true
        showOffer(offer.copy(step = OfferStep.Paying, notice = null))
        viewModelScope.launch {
            try {
                val userId = userId()
                var soldAs: DeepDiveProduct? = null
                runAuthorizedWithRefresh {
                    soldAs = stillForSale { client.createDeepDiveJob(state.apiBaseUrl, requireTokens().accessToken, offer.dive) }
                }?.let { throw it }
                // Not for sale: paid for on another phone since the price was shown. It opens, and nobody pays twice.
                when (soldAs) {
                    null -> startPaidDeepDive(offer.dive)
                    offer.product -> payFor(offer, userId, activity)
                    // It has another price now: that one is shown first, and nothing is paid with this tap.
                    else -> {
                        isBuying = false
                        showOffer(offer.copy(product = soldAs ?: offer.product))
                        refreshOffer(offer.dive, askedAgain = true)
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                showOffer(offer.failedWith(error))
            } finally {
                isBuying = false
            }
            state.deepDiveOffer?.takeIf { it.waitedFor(offer.dive) }?.let { onRefreshDeepDiveOffer(it.dive) }
        }
    }

    /** Google's payment window for [offer], then what came of it. */
    private suspend fun payFor(offer: DeepDiveOffer, userId: String, activity: Activity) {
        keepPurchaseWaiting(true)
        val result = playBilling.buy(activity, userId, offer)
        trackEvent("deep_dive_payment", mapOf("ticker" to offer.ticker, "result" to result.javaClass.simpleName))
        when (result) {
            is PaymentResult.Bought -> confirmPayment(offer, userId, result.purchases, OfferNotice.PaymentFailed)
            PaymentResult.AlreadyOwned -> confirmPayment(offer, userId, emptyList(), OfferNotice.EarlierPaymentOpen)
            PaymentResult.Cancelled -> showOffer(offer.copy(notice = null))
            is PaymentResult.Failed -> showOffer(offer.copy(notice = result.notice))
        }
    }

    override fun onRestorePurchase(dive: DeepDiveKey, order: String) {
        if (state.deepDiveRestore?.isBusy == true) return
        if (isBuying) {
            publish(state.copy(deepDiveRestore = RestoreTry(AppMessages.UNEXPECTED)))
            return
        }
        publish(state.copy(deepDiveRestore = RestoreTry()))
        viewModelScope.launch {
            var found: RestoredPurchase? = null
            val error = runAuthorizedWithRefresh {
                found = client.restoreDeepDivePurchase(state.apiBaseUrl, requireTokens().accessToken, dive.ticker, order.trim())
            }
            val purchase = found
            if (error != null || purchase == null) {
                error?.let(::trackApiError)
                val answer = error as? ProductApiException
                publish(state.copy(deepDiveRestore = RestoreTry(DeepDiveOfferCopy.restoreFailed(answer?.code, answer?.errorCode))))
                return@launch
            }
            publish(state.copy(deepDiveRestore = null))
            // The price that may still be on its way must not put the offer back. The receipt can also be for another
            // period, which was never made: then this offer stands, and a message starts the one that was paid.
            if (purchase.reportId != null || purchase.dive == dive) offerJob?.cancel()
            purchase.reportId?.let { openRestoredReport(dive, it) } ?: startPaidDeepDive(purchase.dive)
        }
    }

    /**
     * The Deep Dive of a purchase found on the offer of [offered] exists already. It is opened, never asked for again:
     * after newer results `POST /jobs` would want a new payment.
     */
    private fun openRestoredReport(offered: DeepDiveKey, reportId: String) {
        val ticker = offered.ticker
        if (state.deepDiveOffer?.dive == offered) publish(state.copy(deepDiveOffer = null))
        navigator.replaceWhere(Destination.Report(reportId, ticker)) {
            it is Destination.DeepDiveRunning && it.dive == offered
        }
        if ((navigator.tabTop.destination as? Destination.Report)?.reportId == reportId) {
            openHistoryReport(reportId)
        } else {
            publish(
                state.copy(
                    message = DEEP_DIVE_READY_MESSAGE,
                    messageAction = MessageAction.OpenReport(DEEP_DIVE_READY_MESSAGE, reportId, ticker)
                )
            )
        }
        refreshReportHistory()
        refreshMonitorSnapshots()
    }

    // ---- "Would you pay for this?" (asked once per phone)

    override fun onReportRead(entryId: String, report: DeepDiveReportView, left: Boolean) {
        if (!state.mayAskWouldPay || !WouldPay.fits(report) || wouldPayJob?.isActive == true) return
        val ticker = report.ticker?.trim()?.ifBlank { null } ?: return
        if (WouldPay.entryToAsk(navigator, entryId, report.reportId, left) == null) return
        wouldPayJob = viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                client.askDeepDiveSales(state.apiBaseUrl, requireTokens().accessToken, ticker)
            }
            val refusal = error as? ProductApiException
            when (WouldPay.salesOpen(if (error == null) 200 else refusal?.code, refusal?.errorCode)) {
                true -> endWouldPay()
                // Not known now: the question keeps its one chance for another report.
                null -> Unit
                false -> {
                    // The person may have moved on meanwhile.
                    val under = WouldPay.entryToAsk(navigator, entryId, report.reportId, left)
                    if (under == null || !state.mayAskWouldPay) return@launch
                    sessionStore.setWouldPayDone()
                    publish(state.copy(mayAskWouldPay = false, wouldPay = WouldPayAsk(under, report.reportId, report.ticker)))
                }
            }
        }
    }

    override fun onAnswerWouldPay(answer: WouldPayAnswer?) {
        val ask = state.wouldPay ?: return
        if (answer == null || ask.thanked) {
            publish(state.copy(wouldPay = null))
            return
        }
        publish(state.copy(wouldPay = ask.copy(thanked = true)))
        viewModelScope.launch {
            // Lost without a connection: one answer is not worth a message.
            runAuthorizedWithRefresh {
                client.submitReportFeedback(
                    baseUrl = state.apiBaseUrl,
                    accessToken = requireTokens().accessToken,
                    reportId = ask.reportId,
                    ticker = ask.ticker,
                    code = answer.code,
                    sourceSurface = "deep_dive_end"
                )
            }
        }
    }

    private fun endWouldPay() {
        if (state.mayAskWouldPay) sessionStore.setWouldPayDone()
        publish(state.copy(mayAskWouldPay = false, wouldPay = null))
    }

    private suspend fun confirmPayment(
        offer: DeepDiveOffer,
        userId: String,
        fresh: List<PlayPurchase>,
        otherwise: OfferNotice
    ) {
        showOffer(offer.copy(step = OfferStep.Confirming, notice = null))
        val delivery = checkout.deliver(userId, fresh)
        keepPurchaseWaiting(delivery.open)
        sayPaid(delivery.paid - offer.dive)
        val next = checkout.after(offer, delivery, newestPeriod(offer.ticker), asked = false) {
            offer.copy(notice = delivery.notice ?: otherwise)
        }
        when {
            next == null -> startPaidDeepDive(offer.dive)
            next.step == OfferStep.Loading -> askAgain(offer.dive)
            else -> showOffer(next)
        }
    }

    /**
     * A payment this phone started may have come in while the app was closed, or could not be confirmed: hands it to
     * the server. Does nothing on a phone that never opened the payment window.
     */
    private fun deliverWaitingPurchases() {
        if (isBuying || state.tokens == null || !purchasePrefs.getBoolean(KEY_PURCHASE_WAITING, false)) return
        viewModelScope.launch {
            // Google or the server cannot be reached: tried again the next time the app opens.
            val delivery = runCatchingNonCancellation { checkout.deliver(userId()) }.getOrNull() ?: return@launch
            keepPurchaseWaiting(delivery.open || isBuying)
            val offered = state.deepDiveOffer?.dive
            when {
                offered == null -> Unit
                offered in delivery.paid -> startPaidDeepDive(offered)
                delivery.paysCompanyOf(offered) -> askAgain(offered)
            }
            sayPaid(delivery.paid - setOfNotNull(offered))
            if (delivery.alreadyPaid.isNotEmpty()) publish(state.copy(message = OfflineCopy.SECOND_PAYMENT))
        }
    }

    /**
     * A payment for the company of [dive] came in just now, maybe for the same period under its other name: the server is
     * asked again before a price is shown. An entry that is not on screen loses its offer, and asks with its Retry.
     */
    private fun askAgain(dive: DeepDiveKey) {
        val top = navigator.tabTop.destination as? Destination.DeepDiveRunning
        if (state.isDeepDiveRunning || top?.dive != dive) {
            if (state.deepDiveOffer?.dive == dive) publish(state.copy(deepDiveOffer = null))
            return
        }
        selectTicker(dive.ticker)
        runDeepDive(dive, askedAgain = true)
    }

    /** The name of the newest period of [ticker], when the picker has loaded it. */
    private fun newestPeriod(ticker: String): String? =
        state.deepDivePeriods?.takeIf { it.ticker == ticker }?.choices?.newest

    /** Builds what was just paid when its entry is on screen; otherwise says so, with Start. */
    private fun startPaidDeepDive(dive: DeepDiveKey) {
        val top = navigator.tabTop.destination as? Destination.DeepDiveRunning
        if (state.isDeepDiveRunning || top?.dive != dive) {
            if (state.deepDiveOffer?.dive == dive) publish(state.copy(deepDiveOffer = null))
            sayPaid(setOf(dive))
            return
        }
        selectTicker(dive.ticker)
        runDeepDive(dive, justPaid = true)
    }

    private fun sayPaid(dives: Set<DeepDiveKey>) {
        val dive = dives.firstOrNull() ?: return
        val message = AppMessages.deepDivePaid(dive.name)
        publish(state.copy(message = message, messageAction = MessageAction.StartDeepDive(message, dive.ticker, dive.period)))
    }

    /** Shows [offer], unless its entry has moved on to something else meanwhile. */
    private fun showOffer(offer: DeepDiveOffer) {
        if (state.deepDiveOffer?.dive == offer.dive) publish(state.copy(deepDiveOffer = offer))
    }

    private fun keepPurchaseWaiting(waiting: Boolean) {
        purchasePrefs.edit().putBoolean(KEY_PURCHASE_WAITING, waiting).apply()
    }

    /** This phone's ID at Thesis: a purchase carries it. */
    private suspend fun userId(): String {
        state.userProfile?.let { return it.userId }
        runAuthorizedWithRefresh {
            // Read first: `state` taken before the call would put back what changed meanwhile.
            val profile = client.getUserProfile(state.apiBaseUrl, requireTokens().accessToken)
            publish(state.copy(userProfile = profile))
        }?.let { throw it }
        return checkNotNull(state.userProfile).userId
    }

    // Picks up polling a Deep Dive that was still running when the screen or app closed.
    private fun resumeDeepDiveIfRunning() {
        val jobId = deepDiveResumePrefs.getString(KEY_RESUME_JOB_ID, null)
        if (jobId == null) {
            dropIdleRunningEntries()
            return
        }
        val startedAt = deepDiveResumePrefs.getLong(KEY_RESUME_STARTED_AT, 0L)
        if (System.currentTimeMillis() - startedAt > DEEP_DIVE_MAX_WAIT_MS) {
            clearDeepDiveInFlight()
            dropIdleRunningEntries()
            return
        }
        if (deepDivePoll?.isActive == true || state.isDeepDiveRunning) return
        val ticker = deepDiveResumePrefs.getString(KEY_RESUME_TICKER, null)
        activeDeepDiveJobId = jobId
        publish(
            state.copy(
                selectedTicker = state.selectedTicker ?: ticker,
                isDeepDiveRunning = true,
                deepDiveBuildTicker = ticker?.trim()?.uppercase()?.ifBlank { null },
                // Absent in a job saved by an older version of the app: the newest one.
                deepDiveBuildPeriod = deepDiveResumePrefs.getString(KEY_RESUME_PERIOD, null),
                jobStatus = "running",
                deepDiveError = null
            )
        )
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh { pollDeepDiveJob(jobId) }
            // The job may already have ended (complete, then the report fetch failed): its failure still ends the build.
            if (error != null && (activeDeepDiveJobId == null || activeDeepDiveJobId == jobId)) {
                activeDeepDiveJobId = null
                clearDeepDiveInFlight()
                // The restored running entry shows the failure (with Retry) rather than an empty search.
                val message = toMessage(error)
                publish(state.copy(isDeepDiveRunning = false, message = message, deepDiveError = message))
            }
        }
    }

    /**
     * A `DeepDiveRunning` entry restored (process death, recreate) with no job left to follow would only show a
     * second copy of the Research search: remove it, so back and the tab show what was under it.
     */
    private fun dropIdleRunningEntries() {
        if (state.isDeepDiveRunning) return
        navigator.removeWhere { it is Destination.DeepDiveRunning }
    }

    private fun saveDeepDiveInFlight(jobId: String, dive: DeepDiveKey) {
        deepDiveResumePrefs.edit()
            .putString(KEY_RESUME_JOB_ID, jobId)
            .putString(KEY_RESUME_TICKER, dive.ticker)
            .putString(KEY_RESUME_PERIOD, dive.period)
            .putLong(KEY_RESUME_STARTED_AT, System.currentTimeMillis())
            .apply()
    }

    private fun clearDeepDiveInFlight() {
        deepDiveResumePrefs.edit().clear().apply()
    }

    /**
     * Ends [jobId]'s build: forgets it and clears its resume prefs. False (and nothing changes) when [jobId] is not
     * the job the app follows any more, so a poll that outlived its build cannot end the current one.
     */
    private fun endDeepDiveJob(jobId: String): Boolean {
        if (activeDeepDiveJobId != jobId) return false
        activeDeepDiveJobId = null
        clearDeepDiveInFlight()
        return true
    }

    fun refreshReportHistory() {
        historyInFlight++
        publish(state.copy(isHistoryLoading = true))
        withAuthorizedCall(onDone = {
            historyInFlight = (historyInFlight - 1).coerceAtLeast(0)
            publish(state.copy(isHistoryLoading = historyInFlight > 0))
        }, onError = {
            tabFreshness.invalidate(ShellTab.Research)
            // History ends its skeleton on this and shows its failed state with Try again (state.message is the
            // snackbar text withAuthorizedCall has just published).
            publish(state.copy(historyLoadError = state.message ?: AppMessages.LOAD_FAILED))
        }) {
            val reports = client.listReports(state.apiBaseUrl, requireTokens().accessToken)
            publish(state.copy(reportHistory = reports, reportHistoryLoaded = true, historyLoadError = null))
            followDeepDives()
            refreshHeldNameDetail()
            loadReportSummaries()
            syncCompanyNotes()
            allNotes()
            if (reportNotesJob?.isActive != true) reportNotesJob = viewModelScope.launch { syncReportNotes(reports) }
        }
    }

    /** Fills [UiState.reportSummaries] from the cache for every report in the history (company, filing period). */
    private suspend fun loadReportSummaries() {
        publishSavedSummaries()
        // In the background, so the history spinner and the notes trail don't wait for these reads.
        if (summaryRefetchJob?.isActive != true) {
            summaryRefetchJob = viewModelScope.launch { refetchMissingSummaries() }
        }
    }

    private suspend fun publishSavedSummaries() {
        val summaries = state.reportHistory.mapNotNull { item ->
            runCatchingNonCancellation { cacheStore.getReportSummary(item.reportId) }.getOrNull()?.let { item.reportId to it }
        }.toMap()
        if (summaries.isNotEmpty()) publish(state.copy(reportSummaries = state.reportSummaries + summaries))
    }

    /**
     * Summaries cached before they read the fact pack decode as null (OfflineJsonCodec SUMMARY_CACHE_VERSION), so
     * the Names and Research rows would lose their company name and period until each report is opened again. The
     * most recent Deep Dives without a summary are read again here (GET /reports/:id, a stored report: no build and
     * no paid work) and cached, so this happens once per report. Bounded to [SUMMARY_REFETCH_LIMIT] reports.
     */
    private suspend fun refetchMissingSummaries() {
        val missing = state.reportHistory
            .filter { it.type.equals("deep_dive", ignoreCase = true) && it.reportId.isNotBlank() }
            .filter { it.reportId !in state.reportSummaries && it.reportId !in summaryRefetchFailed }
            .sortedByDescending { it.createdAt }
            .take(SUMMARY_REFETCH_LIMIT)
        if (missing.isEmpty()) return
        val fetched = missing.mapNotNull { item ->
            runCatchingNonCancellation {
                val report = client.getDeepDiveReport(state.apiBaseUrl, requireTokens().accessToken, item.reportId)
                cacheStore.cacheReportSummary(report)
                report.toSummaryOrNull()?.let { item.reportId to it }
            }.getOrNull().also { if (it == null) summaryRefetchFailed += item.reportId }
        }.toMap()
        if (fetched.isNotEmpty()) publish(state.copy(reportSummaries = state.reportSummaries + fetched))
    }

    /**
     * [byPerson]: the person opened it, which makes it recent from the tap on. False when the app loads the page on
     * screen again by itself, such as after a restart: that counts only for an open that has not loaded yet.
     * Reading a Deep Dive never puts a company the person removed back on Companies (D20).
     */
    fun openHistoryReport(reportId: String, byPerson: Boolean = true) {
        val generation = ++reportOpenGeneration
        if (byPerson) openedByPerson[reportId] = System.currentTimeMillis()
        viewModelScope.launch {
            publish(state.copy(isOpeningReport = true, message = null, deepDiveError = null))
            val error = runAuthorizedWithRefresh {
                val report = client.getDeepDiveReport(state.apiBaseUrl, requireTokens().accessToken, reportId)
                val opened = openNote(report.reportId)
                val note = opened.note
                cacheStore.cacheDeepDive(report, notePinned = !note?.content.isNullOrBlank())
                cacheReportExtras(report, note)
                // A newer open (another report tapped meanwhile) wins; this result is only cached.
                if (generation != reportOpenGeneration) return@runAuthorizedWithRefresh
                publish(
                    state.copy(
                        deepDiveReport = report,
                        deepDiveLoadedFromCache = false,
                        reportNote = note,
                        reportNoteDraft = draftOf(report.reportId, note),
                        isSavingNote = false,
                        convictionTimeline = emptyList(),
                        convictionTimelineError = null,
                        oppositeCase = null,
                        oppositeCaseError = null,
                        isGeneratingOppositeCase = false,
                        scenarioResult = null,
                        isRunningScenario = false,
                        message = if (opened.isUnread) OfflineCopy.NOTE_UNREAD else state.message,
                        deepDiveError = null
                    )
                )
                if (report.reportId in noteKeeper.unsent) viewModelScope.launch { noteKeeper.send(report.reportId) }
                val tickerSafe = report.ticker ?: "unknown"
                openedByPerson.remove(reportId)?.let { openedAt ->
                    sessionStore.saveLastViewedReport(report.reportId, tickerSafe, "DEEP_DIVE", atMs = openedAt)
                    publish(
                        state.copy(
                            lastViewedReport = sessionStore.getLastViewedReport(),
                            reportOpenedAtMs = sessionStore.markReportOpened(report.reportId, openedAt)
                        )
                    )
                }
                refreshConvictionForReport(report)
                trackEvent(
                    "deep_dive_viewed",
                    mapOf(
                        "report_id" to report.reportId,
                        "ticker" to tickerSafe
                    )
                )
                trackEvent(
                    "report_opened",
                    mapOf(
                        "report_id" to report.reportId,
                        "source" to "history_network"
                    )
                )
            }
            if (error != null) {
                val cached = cacheStore.getCachedDeepDive(reportId)
                val opened = openNote(reportId, onPhone = true)
                if (generation != reportOpenGeneration) return@launch
                if (cached != null) {
                    publish(
                        state.copy(
                            isOpeningReport = false,
                            deepDiveReport = cached,
                            deepDiveLoadedFromCache = true,
                            reportNote = opened.note,
                            reportNoteDraft = draftOf(reportId, opened.note),
                            isSavingNote = false,
                            convictionTimeline = emptyList(),
                            convictionTimelineError = AppMessages.CONVICTION_OFFLINE,
                            oppositeCase = null,
                            oppositeCaseError = AppMessages.OPPOSITE_CASE_OFFLINE,
                            isGeneratingOppositeCase = false,
                            scenarioResult = null,
                            isRunningScenario = false,
                            message = AppMessages.REPORT_OFFLINE + if (opened.isUnread) " ${OfflineCopy.NOTE_UNREAD}" else "",
                            deepDiveError = null
                        )
                    )
                    openedByPerson.remove(reportId)?.let { openedAt ->
                        // Read offline is still an open (Research's "You read ... ago", D-09).
                        publish(state.copy(reportOpenedAtMs = sessionStore.markReportOpened(cached.reportId, openedAt)))
                    }
                    trackEvent(
                        "cache_hit",
                        mapOf(
                            "artifact" to "deep_dive",
                            "report_id" to reportId
                        )
                    )
                    trackEvent(
                        "report_opened",
                        mapOf(
                            "report_id" to reportId,
                            "source" to "history_cache"
                        )
                    )
                } else {
                    trackEvent(
                        "cache_miss",
                        mapOf(
                            "artifact" to "deep_dive",
                            "report_id" to reportId
                        )
                    )
                    val message = toMessage(error)
                    publish(state.copy(isOpeningReport = false, message = message, deepDiveError = message))
                }
            } else if (generation == reportOpenGeneration) {
                publish(state.copy(isOpeningReport = false))
            }
        }
    }

    /** The note of a Deep Dive that opens. [isUnread]: whether there is one is not known now. */
    private class OpenNote(val note: ReportNoteView?, val isUnread: Boolean)

    /** Reads the note of [reportId] from the server, else from this phone ([onPhone]: only there). */
    private suspend fun openNote(reportId: String, onPhone: Boolean = false): OpenNote {
        if (!onPhone) {
            val answer = runCatchingNonCancellation {
                noteKeeper.fresh(reportId) {
                    client.getReportNote(state.apiBaseUrl, requireTokens().accessToken, reportId)
                        ?.let { ServerNote(it.content, it.updatedAt) }
                }
            }
            if (answer.isSuccess) {
                return OpenNote(answer.getOrNull()?.let { ReportNoteView(it.text, it.updatedAt.orEmpty()) }, isUnread = false)
            }
        }
        val saved = runCatchingNonCancellation { cacheStore.getCachedReportNote(reportId) }.getOrNull()
            ?: return OpenNote(null, isUnread = reportId !in noteKeeper.unsent)
        noteKeeper.saw(reportId, ServerNote(saved.text, saved.updatedAt), fresh = false)
        return OpenNote(ReportNoteView(saved.text, saved.updatedAt.orEmpty()), isUnread = false)
    }

    /** What the note box opens with: words that still wait on this phone, else the saved note. */
    private fun draftOf(reportId: String, note: ReportNoteView?): String =
        noteKeeper.unsent[reportId]?.text ?: note?.content.orEmpty()

    fun dismissResumeCard() {
        sessionStore.clearLastViewedReport()
        publish(state.copy(lastViewedReport = null))
    }

    /**
     * Loads a War Room. [announce] = false is the open War Room's background auto-refresh: no message (so no
     * snackbar every minute), no `war_room_viewed` event, and a failure keeps the loaded War Room on screen
     * without an error.
     */
    fun openWarRoom(warRoomId: String, announce: Boolean = true) {
        val normalizedWarRoomId = warRoomId.trim()
        if (normalizedWarRoomId.isBlank()) {
            if (announce) publish(state.copy(message = AppMessages.OPEN_WAR_ROOM_FIRST))
            return
        }

        viewModelScope.launch {
            if (announce) {
                publish(state.copy(isWarRoomLoading = true, message = null, warRoomError = null))
            } else {
                publish(state.copy(isWarRoomLoading = true))
            }
            val error = runAuthorizedWithRefresh {
                val warRoom = client.getWarRoom(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedWarRoomId
                )
                if (!announce) {
                    publish(state.copy(warRoom = warRoom, warRoomError = null))
                    return@runAuthorizedWithRefresh
                }
                publish(
                    state.copy(
                        warRoom = warRoom,
                        warRoomError = null,
                    )
                )
                trackEvent(
                    "war_room_viewed",
                    mapOf(
                        "war_room_id" to warRoom.warRoomId,
                        "ticker" to warRoom.ticker,
                        "phase_count" to warRoom.phases.size
                    )
                )
            }
            if (error != null && !announce) {
                publish(state.copy(isWarRoomLoading = false))
                return@launch
            }
            if (error != null) {
                val message = toMessage(error)
                publish(
                    state.copy(
                        isWarRoomLoading = false,
                        warRoomError = message,
                        message = message
                    )
                )
                return@launch
            }
            publish(state.copy(isWarRoomLoading = false))
        }
    }

    fun refreshWarRoom(announce: Boolean = true) {
        val warRoomId = state.warRoom?.warRoomId?.trim().orEmpty()
        if (warRoomId.isBlank()) {
            return
        }
        // A background refresh never stacks on a load that is still running.
        if (!announce && state.isWarRoomLoading) return
        openWarRoom(warRoomId, announce)
    }

    private fun maybeRefreshScenarioStressTemplates() {
        refreshScenarioStressTemplates()
    }

    private fun refreshConvictionForReport(report: DeepDiveReportView) {
        refreshConvictionTimeline(report.ticker)
        refreshOppositeCase(report.reportId)
    }

    fun resumeLastViewed(lastViewedReport: LastViewedReport) {
        when (lastViewedReport.type) {
            "PULSE" -> {
                val referenceDate = lastViewedReport.referenceDate
                if (!referenceDate.isNullOrBlank()) {
                    loadPulseByDate(referenceDate, rememberAsLastViewed = true)
                } else {
                    refreshPulse(rememberAsLastViewed = true)
                }
            }

            else -> openHistoryReport(lastViewedReport.reportId)
        }
    }

    fun refreshPulse(rememberAsLastViewed: Boolean = false) {
        pulseRememberRequested = pulseRememberRequested || rememberAsLastViewed
        pulseRefreshJob?.cancel()
        pulseRequestedDate = null
        val generation = ++pulseGeneration
        publish(state.copy(isPulseRefreshing = true, message = null, pulseError = null))
        pulseRefreshJob = viewModelScope.launch {
          try {
            val fetchLatest: suspend () -> Unit = {
                val pulse = client.getLatestPulse(state.apiBaseUrl, requireTokens().accessToken)
                cacheStore.cachePulse(pulse)
                publish(
                    state.copy(
                        pulseReport = pulse,
                        pulseLoadedFromCache = false,
                        pulseError = null,
                        pulseFailureKind = null
                    )
                )
                // Consumed only here, with no suspension point before rememberPulse, so a refresh
                // cancelled mid-way leaves the request for the next one.
                if (pulseRememberRequested) {
                    pulseRememberRequested = false
                    rememberPulse(pulse)
                }
                trackEvent(
                    "pulse_viewed",
                    mapOf("report_id" to pulse.reportId)
                )
                trackEvent(
                    "pulse_opened",
                    mapOf(
                        "report_id" to pulse.reportId,
                        "source" to "network"
                    )
                )
            }
            var error = runAuthorizedWithRefresh(fetchLatest)
            if (error is IOException) {
                // One quiet retry: a single dropped or stale connection should not send the user to the saved copy.
                delay(PULSE_RETRY_DELAY_MS)
                error = runAuthorizedWithRefresh(fetchLatest)
            }
            if (error != null) {
                tabFreshness.invalidate(ShellTab.Today)
                val failureKind = RefreshFailure.classify(error, isDeviceOnline())
                Log.w(LOG_TAG, RefreshFailure.logLine("pulse", error, failureKind))
                publish(state.copy(pulseFailureKind = failureKind))
                val cachedPulse = cacheStore.getCachedPulse()
                if (cachedPulse != null) {
                    publish(
                        state.copy(
                            pulseReport = cachedPulse,
                            pulseLoadedFromCache = true,
                            pulseError = null,
                            message = RefreshFailure.cachedPulseMessage(failureKind)
                        )
                    )
                    if (pulseRememberRequested) {
                        pulseRememberRequested = false
                        rememberPulse(cachedPulse)
                    }
                    trackEvent(
                        "cache_hit",
                        mapOf(
                            "artifact" to "pulse_latest",
                            "report_id" to cachedPulse.reportId,
                            "failure_kind" to failureKind.name
                        )
                    )
                    trackEvent(
                        "pulse_opened",
                        mapOf(
                            "report_id" to cachedPulse.reportId,
                            "source" to "cache"
                        )
                    )
                } else {
                    trackEvent(
                        "cache_miss",
                        mapOf("artifact" to "pulse_latest", "failure_kind" to failureKind.name)
                    )
                    val message = toMessage(error).let { generic ->
                        RefreshFailure.noCacheMessage(failureKind) ?: generic
                    }
                    publish(state.copy(message = message, pulseError = message))
                }
            }
          } finally {
            if (generation == pulseGeneration) publish(state.copy(isPulseRefreshing = false))
          }
        }
    }

    fun loadPulseByDate(date: String, rememberAsLastViewed: Boolean = false) {
        // A specific day was asked for: a still-running "latest" refresh must not replace it.
        pulseRefreshJob?.cancel()
        pulseRememberRequested = false
        val trimmed = date.trim()
        // Set before the check, so an entry with a malformed date does not ask again on every recomposition.
        pulseRequestedDate = trimmed
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(trimmed)) {
            publish(state.copy(message = AppMessages.PULSE_DATE_UNREADABLE))
            return
        }
        // Race fix (5.5): the dated load is the Pulse job too, so a later refresh or another date cancels it.
        val generation = ++pulseGeneration
        publish(state.copy(isPulseRefreshing = true, message = null, pulseError = null))
        pulseRefreshJob = viewModelScope.launch {
          try {
            val error = runAuthorizedWithRefresh {
                val pulse = client.getPulseByDate(state.apiBaseUrl, requireTokens().accessToken, trimmed)
                publish(
                    state.copy(
                        pulseReport = pulse,
                        pulseLoadedFromCache = false,
                        pulseError = null
                    )
                )
                if (rememberAsLastViewed) {
                    rememberPulse(pulse, trimmed)
                }
                trackEvent(
                    "pulse_viewed",
                    mapOf(
                        "report_id" to pulse.reportId,
                        "requested_date" to trimmed
                    )
                )
                trackEvent(
                    "pulse_opened",
                    mapOf(
                        "report_id" to pulse.reportId,
                        "requested_date" to trimmed,
                        "source" to "network"
                    )
                )
            }
            if (error != null) {
                val message = toMessage(error)
                publish(state.copy(message = message, pulseError = message))
            }
          } finally {
            if (generation == pulseGeneration) publish(state.copy(isPulseRefreshing = false))
          }
        }
    }

    /** [onReady] writes the file off the main thread and shares it; a failure there is reported as an export failure. */
    fun exportPulsePdf(onReady: suspend (PulsePdfDownload) -> Unit) {
        // One export at a time: a second tap while the arc runs would start a parallel download and share sheet.
        if (state.isExportingPulse) return
        // Marked before the request goes out, so a second tap in the same frame finds the export running.
        publish(state.copy(isExportingPulse = true))
        viewModelScope.launch {
          try {
            var download: PulsePdfDownload? = null
            val pulse = state.pulseReport
            val exportDate = pulse?.cycleEnd?.take(10)
                ?.takeIf { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }
            val error = runAuthorizedWithRefresh {
                val accessToken = requireTokens().accessToken
                val bytes = if (exportDate != null) {
                    client.getPulsePdfByDate(state.apiBaseUrl, accessToken, exportDate)
                } else {
                    client.getLatestPulsePdf(state.apiBaseUrl, accessToken)
                }
                val filenameDate = exportDate ?: pulse?.generatedAt?.take(10)?.ifBlank { null } ?: "latest"
                val reportId = pulse?.reportId?.ifBlank { null } ?: "pulse"
                download = PulsePdfDownload(
                    bytes = bytes,
                    filename = "thesis-pulse-$filenameDate-$reportId.pdf"
                )
            }

            if (error != null) {
                publish(state.copy(message = toMessage(error)))
                return@launch
            }

            val ready = download
            if (ready == null) {
                publish(state.copy(message = AppMessages.PULSE_PDF_FAILED))
                return@launch
            }

            // No "ready" message: the share sheet opening is the feedback.
            trackEvent(
                "export_generated",
                mapOf(
                    "artifact" to "pulse_pdf",
                    "report_id" to (pulse?.reportId ?: "unknown")
                )
            )
            try {
                onReady(ready)
                publish(state.copy(pulseExportDoneAt = System.currentTimeMillis()))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                trackApiError(error)
                publish(state.copy(message = AppMessages.PULSE_PDF_FAILED))
            }
          } finally {
            publish(state.copy(isExportingPulse = false))
          }
        }
    }

    fun refreshMacroStress(days: Int = state.sentimentRangeDays) {
        val normalizedDays = normalizeMacroStressRange(days)
        // Update selection immediately so the chosen range is always the one displayed/requested.
        if (state.sentimentRangeDays != normalizedDays) {
            publish(state.copy(sentimentRangeDays = normalizedDays, sentimentLongHistory = emptyList()))
        }
        macroStressRefreshJob?.cancel()
        val generation = ++macroGeneration
        publish(state.copy(isMacroRefreshing = true))
        macroStressRefreshJob = viewModelScope.launch {
          try {
            val error = runAuthorizedWithRefresh {
                val current = client.getCurrentMacroStress(
                    state.apiBaseUrl,
                    requireTokens().accessToken
                )
                // At least two weeks whatever the range: the header compares with a reading about 7 days old
                // ("rose 6 points this week"), which a 7-day window may not hold (5.9.2).
                val history = client.getMacroStressHistory(
                    state.apiBaseUrl,
                    requireTokens().accessToken,
                    normalizedDays.coerceIn(MACRO_HISTORY_MIN_DAYS, DAILY_RANGE_MAX)
                ).sortedByDescending { it.marketDate }
                // One score a week or a month: only the chart reads it, so it stays out of the days above.
                val long = if (normalizedDays > DAILY_RANGE_MAX) {
                    client.getMacroStressHistory(state.apiBaseUrl, requireTokens().accessToken, normalizedDays)
                } else {
                    emptyList()
                }
                cacheStore.cacheSentiment(current, history)
                publish(
                    state.copy(
                        sentimentCurrent = current,
                        sentimentHistory = history,
                        sentimentLongHistory = long,
                        sentimentRangeDays = normalizedDays,
                        sentimentError = null
                    )
                )
            }
            if (error != null) {
                tabFreshness.invalidate(ShellTab.Today)
                val failureKind = RefreshFailure.classify(error, isDeviceOnline())
                Log.w(LOG_TAG, RefreshFailure.logLine("macro_stress", error, failureKind))
                val cachedCurrent = cacheStore.getCachedSentimentCurrent()
                val cachedHistory = cacheStore.getCachedSentimentHistory(normalizedDays)
                if (cachedCurrent != null || cachedHistory.isNotEmpty()) {
                    publish(
                        state.copy(
                            sentimentCurrent = cachedCurrent,
                            sentimentHistory = cachedHistory,
                            sentimentRangeDays = normalizedDays,
                            sentimentError = RefreshFailure.cachedMacroStressMessage(failureKind)
                        )
                    )
                    trackEvent(
                        "cache_hit",
                        mapOf(
                            "artifact" to "macro_stress",
                            "artifact_legacy" to "sentiment",
                            "range_days" to normalizedDays
                        )
                    )
                } else {
                    trackEvent(
                        "cache_miss",
                        mapOf(
                            "artifact" to "macro_stress",
                            "artifact_legacy" to "sentiment",
                            "range_days" to normalizedDays
                        )
                    )
                    publish(
                        state.copy(
                            sentimentCurrent = null,
                            sentimentHistory = emptyList(),
                            sentimentRangeDays = normalizedDays,
                            sentimentError = toMessage(error)
                        )
                    )
                }
            }
          } finally {
            if (generation == macroGeneration) publish(state.copy(isMacroRefreshing = false))
          }
        }
    }

    fun refreshSentiment(days: Int = state.sentimentRangeDays) {
        refreshMacroStress(days)
    }

    fun openMacroStressDashboard(rangeDays: Int = state.sentimentRangeDays) {
        val normalizedDays = normalizeMacroStressRange(rangeDays)
        refreshMacroStress(normalizedDays)
        trackEvent(
            "macro_stress_dashboard_opened",
            mapOf("range_days" to normalizedDays)
        )
        // Keep legacy event for downstream analytics compatibility during transition.
        trackEvent(
            "sentiment_dashboard_opened",
            mapOf("range_days" to normalizedDays)
        )
    }

    fun openSentimentDashboard(rangeDays: Int = state.sentimentRangeDays) {
        openMacroStressDashboard(rangeDays)
    }

    fun openWeeklyDigest(fromPush: Boolean) {
        trackEvent(
            "weekly_digest_opened",
            mapOf("from_push" to fromPush)
        )
    }

    /**
     * Loads the Today page. The server reads a few companies from the SEC per call, so a long list arrives in parts and
     * the page fills in; the whole of it is kept on the phone. A newer refresh replaces an older one.
     */
    private fun refreshToday() {
        if (state.tokens == null) return
        refreshStories()
        todayJob?.cancel()
        val generation = ++todayGeneration
        publish(state.copy(isTodayRefreshing = true))
        todayJob = viewModelScope.launch {
            try {
                val error = runAuthorizedWithRefresh {
                    var part: Int? = 0
                    while (part != null) {
                        val json = client.getToday(state.apiBaseUrl, requireTokens().accessToken, part)
                        val view = TodayParser.parse(json)
                            ?: throw ProductApiException(500, "Today response was missing expected fields.")
                        publish(state.copy(today = view, todayFailed = false))
                        val asked = part
                        part = view.nextPart?.takeIf { it > asked }
                        if (part == null) {
                            todayStore.savePage(json)
                            followReminders(view)
                            keepToday { record -> record.change { it.follow(view) } }
                        }
                    }
                }
                if (error != null) {
                    tabFreshness.invalidate(ShellTab.Today)
                    publish(state.copy(todayFailed = true))
                }
            } finally {
                if (generation == todayGeneration) publish(state.copy(isTodayRefreshing = false))
            }
        }
    }

    /** Loads the weekly company stories. Today never shows an error because of them. */
    private fun refreshStories() {
        if (state.tokens == null) return
        storiesJob?.cancel()
        storiesJob = viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val json = client.getStories(state.apiBaseUrl, requireTokens().accessToken)
                val view = StoriesParser.parse(json)
                    ?: throw ProductApiException(500, "Stories response was missing expected fields.")
                val seen = view.keepSeen(state.storiesSeen)
                todayStore.saveStories(json)
                todayStore.saveStoriesSeen(seen)
                publish(state.copy(stories = view, storiesSeen = seen, storiesFailed = false))
            }
            when {
                error == null -> Unit
                // An older server does not know them: then there is no button.
                error is ProductApiException && error.code == 404 -> {
                    todayStore.saveStories(null)
                    publish(state.copy(stories = null, storiesFailed = true))
                }
                else -> publish(state.copy(storiesFailed = true))
            }
        }
    }

    override fun onRefreshStories() = refreshStories()

    override fun onOpenCompanyStories() {
        navigator.push(Destination.CompanyStories)
    }

    override fun onStorySeen(id: String) {
        if (id in state.storiesSeen) return
        val seen = state.storiesSeen + id
        todayStore.saveStoriesSeen(seen)
        publish(state.copy(storiesSeen = seen))
    }

    /** The saved reminders follow their dates in [view]. */
    private fun followReminders(view: TodayView) {
        val context = getApplication<Application>()
        val saved = todayStore.loadReminders()
        val next = TodayReminders.follow(saved, view, LocalDate.now(), ZoneId.systemDefault())
        if (next != saved) {
            todayStore.saveReminders(next)
            val kept = next.map { it.id }.toSet()
            saved.filter { it.id !in kept }.forEach { DateReminders.cancel(context, it.id) }
            next.filter { it !in saved }.forEach { DateReminders.schedule(context, it) }
        }
        publish(state.copy(todayReminders = TodayReminders.shown(next, LocalDate.now())))
    }

    /** Changes what the phone remembers for Today, saves it and shows it. */
    private fun keepToday(change: (TodayRecord) -> TodayRecord) {
        val next = change(todayRecord)
        if (next == todayRecord) return
        todayRecord = next
        todayStore.saveRecord(next)
        publish(state.copy(todayMemory = next.memory))
    }

    override fun onGuess(guess: TodayGuess) = keepToday { record -> record.change { it.with(guess) } }

    override fun onSalesSeen(ticker: String, quarterEnd: LocalDate) =
        keepToday { record -> record.change { it.salesSeen(ticker, quarterEnd, LocalDate.now()) } }

    /** The app comes on screen, or leaves it: with Today in front, that starts or ends a visit to Today. */
    fun onAppShown() {
        // Stopped by the update page: ask again each time the app comes back, so a limit that was lifted on the
        // server lets the person in without closing the app first (D15).
        if (AppVersionGate.updateRequired.value) {
            viewModelScope.launch { client.checkAppVersion(state.apiBaseUrl) }
        }
        deliverWaitingPurchases()
        if (state.tokens != null) {
            noteKeeper.sendAll()
            readOpenNotesAgain()
        }
        if (state.tokens != null && navigator.currentTab == ShellTab.Today) keepToday { it.come(Instant.now()) }
    }

    /** The notes of the open company page and the open Deep Dive: another phone may have changed them meanwhile. */
    private fun readOpenNotesAgain() {
        // A page that is still loading reads its notes itself.
        val name = state.nameDetail?.takeIf { held ->
            !held.isLoading && navigator.isOnAnyStack { it is Destination.Name && it.ticker.equals(held.ticker, ignoreCase = true) }
        }
        val reportId = state.deepDiveReport?.reportId?.takeIf { id ->
            !state.isOpeningReport && navigator.isOnAnyStack { it is Destination.Report && it.reportId == id }
        }
        noteKeeper.readAgain(openNoteKeys(name, reportId))
    }

    fun onAppHidden() {
        if (state.tokens != null && navigator.currentTab == ShellTab.Today) keepToday { it.leave(state.today, Instant.now()) }
    }

    override fun onRefreshToday() = refreshToday()

    override fun onOpenTodayCalendar() {
        navigator.push(Destination.TodayCalendar)
    }

    override fun onOpenTodayStory() {
        navigator.push(Destination.TodayStory)
    }

    override fun onSetReminder(reminder: TodayReminder, on: Boolean) {
        val context = getApplication<Application>()
        val next = todayStore.loadReminders().filter { it.id != reminder.id } + listOfNotNull(reminder.takeIf { on })
        todayStore.saveReminders(next)
        if (on) DateReminders.schedule(context, reminder) else DateReminders.cancel(context, reminder.id)
        publish(
            state.copy(
                todayReminders = TodayReminders.shown(next, LocalDate.now()),
                message = if (on && !DateReminders.canNotify(context)) TodayPageCopy.NOTIFICATIONS_OFF else state.message
            )
        )
    }

    /** [thenSnapshots]: refresh the board's snapshots after the list (false when the caller refreshes them itself). */
    fun refreshWatchlist(thenSnapshots: Boolean = true) {
        boardStarted()
        withAuthorizedCall(onDone = ::boardFinished, onError = {
            tabFreshness.invalidate(ShellTab.Names)
            // Names ends its skeleton on this and shows its failed state with Try again.
            publish(state.copy(watchlistLoadError = state.message ?: AppMessages.LOAD_FAILED))
        }) {
            val items = client.getWatchlist(state.apiBaseUrl, requireTokens().accessToken)
            publish(state.copy(watchlist = items, watchlistLoaded = true, watchlistLoadError = null))
            followDeepDives()
            if (thenSnapshots) refreshMonitorSnapshots()
        }
    }

    /** [announce]: say "Added X to Names" (Name, the report bar); the Names board's own field shows the row instead. */
    fun addWatchlistTicker(ticker: String, announce: Boolean = true) {
        if (!state.watchlistFeatureEnabled) {
            publish(state.copy(message = AppMessages.NAMES_OFF))
            return
        }
        val normalized = ticker.trim().uppercase()
        // A refused add from the Names field ([announce] false) puts the ticker back in that field with the reason under
        // it, in place of the snackbar (phone re-test N-05). Follows from elsewhere keep the snackbar and leave the field.
        withAuthorizedCall(onError = { error ->
            if (!announce) publish(state.copy(message = null, watchlistAddFailure = addFailureFor(normalized, error)))
        }) {
            val items = client.addWatchlistTicker(
                state.apiBaseUrl,
                requireTokens().accessToken,
                normalized
            )
            publish(
                state.copy(
                    watchlist = items,
                    message = if (announce) NamesCopy.added(normalized) else state.message,
                    researchSettings = stored(state.researchSettings.with(normalized))
                )
            )
            trackEvent(
                "watchlist_ticker_added",
                mapOf("ticker" to normalized, "watchlist_size" to items.size)
            )
            refreshMonitorSnapshots()
            refreshToday()
        }
    }

    suspend fun importHoldingsCsv(csv: String): Result<HoldingsImportResultView> {
        var result: HoldingsImportResultView? = null
        val error = runAuthorizedWithRefresh {
            result = client.importHoldingsCsv(state.apiBaseUrl, requireTokens().accessToken, csv)
        }
        val imported = result
        if (error != null || imported == null) {
            return Result.failure(IllegalStateException(error?.let(::toMessage) ?: AppMessages.IMPORT_FAILED))
        }
        publish(
            state.copy(
                watchlist = imported.watchlist,
                researchSettings = stored(imported.watchlist.fold(state.researchSettings) { settings, ticker -> settings.with(ticker) })
            )
        )
        refreshToday()
        refreshMonitorSnapshots()
        return Result.success(imported)
    }

    /** Every followed company with its number of shares, as a CSV file. Fails when the shares cannot be read: a file without them would look complete. */
    private suspend fun companyListCsv(): Result<String> {
        var holdings: List<HoldingView>? = null
        val error = runAuthorizedWithRefresh {
            holdings = client.getHoldings(state.apiBaseUrl, requireTokens().accessToken)
        }
        val read = holdings
        if (error != null || read == null) {
            return Result.failure(IllegalStateException(error?.let(::toMessage) ?: AppMessages.EXPORT_FAILED))
        }
        return Result.success(CompanyListCsv.build(state.watchlist, state.companyNames, read))
    }

    /** [announce]: say "Removed X from Names" once it is done (Name, the report bar); Names shows its own Undo. */
    fun removeWatchlistTicker(ticker: String, announce: Boolean = false) {
        val normalized = ticker.trim().uppercase()
        if (!state.watchlistFeatureEnabled) {
            publish(
                state.copy(
                    watchlistRemoveFailure = removeFailureFor(normalized),
                    message = AppMessages.NAMES_OFF
                )
            )
            return
        }
        // Known from the start, so a list that arrives meanwhile does not put its Deep Dive's company back.
        onSetResearch(state.researchSettings.removing(normalized))
        // Names hid the row while its Undo snackbar showed: a refused remove brings it back.
        withAuthorizedCall(onError = {
            publish(
                state.copy(
                    watchlistRemoveFailure = removeFailureFor(normalized),
                    researchSettings = stored(state.researchSettings.with(normalized))
                )
            )
        }) {
            val items = client.removeWatchlistTicker(
                state.apiBaseUrl,
                requireTokens().accessToken,
                normalized
            )
            // From Names no message: the board shows its own "Removed X from Names" with Undo.
            publish(
                state.copy(
                    watchlist = items,
                    // The tools forget it too, unless the person asked for it again while the call ran.
                    researchSettings = state.researchSettings.let {
                        if (normalized in it.removed) stored(it.without(normalized)) else it
                    },
                    message = if (announce) NamesCopy.removed(normalized) else state.message
                )
            )
            trackEvent(
                "watchlist_ticker_removed",
                mapOf("ticker" to normalized, "watchlist_size" to items.size)
            )
            refreshMonitorSnapshots()
            refreshToday()
        }
    }

    /**
     * Puts every company with a Deep Dive on Companies (D20), except the ones the person removed. Runs once both lists
     * are here; a company the server refused is not tried again until the app starts anew.
     */
    private fun followDeepDives() {
        if (!state.watchlistLoaded || !state.reportHistoryLoaded) return
        followQuietly(
            deepDivesToFollow(state.reportHistory, state.watchlist, state.researchSettings.removed)
                .filter { tickerKey(it) !in deepDiveFollowTried }
        )
    }

    /** Follows [tickers] one after another without a message; what the person removes meanwhile stays removed. */
    private fun followQuietly(tickers: List<String>) {
        if (!state.watchlistFeatureEnabled || tickers.isEmpty()) return
        val before = deepDiveFollowJob
        deepDiveFollowTried += tickers.map(::tickerKey)
        deepDiveFollowJob = viewModelScope.launch {
            before?.join()
            var added = false
            for (ticker in tickers) {
                val key = tickerKey(ticker)
                if (key !in deepDiveFollowTried) return@launch
                val unwanted = state.researchSettings.removed.any { tickerKey(it) == key } || followWanted.keys.any { tickerKey(it) == key }
                if (unwanted || state.watchlist.any { tickerKey(it) == key }) continue
                val error = runAuthorizedWithRefresh {
                    val items = client.addWatchlistTicker(state.apiBaseUrl, requireTokens().accessToken, ticker)
                    // Removed while the call ran: the remove's own answer is the newer one.
                    if (state.researchSettings.removed.none { tickerKey(it) == key }) publish(state.copy(watchlist = items))
                    added = true
                }
                // The next refresh tries again, except a company the server refuses (unknown, or the list is full).
                val refused = error is ProductApiException && error.code in 400..499 && error.code != 401 && error.code != 429
                if (error != null && !refused) deepDiveFollowTried -= key
            }
            if (added) {
                refreshMonitorSnapshots()
                refreshToday()
            }
        }
    }

    /** The follow state each ticker's report bookmark last asked for, while its server sync runs (phone test D-02). */
    private val followWanted = mutableMapOf<String, Boolean>()
    private val followSyncing = mutableSetOf<String>()

    /**
     * Follows or unfollows [ticker] from a report's bookmark. Fast taps used to race (phone test D-02): each tap read
     * the server's last list, several adds and removes flew at once, and whichever answered last won, so four taps
     * could drop the name on the server while the icon said "Following". Now the bookmark flips at once (the list
     * shows the wanted state), and one sync per ticker runs the calls one after another until the server matches the
     * last tap; only then is the server's list published. A failure restores the server's list.
     */
    fun setFollowing(ticker: String, on: Boolean) {
        val normalized = ticker.trim().uppercase()
        if (normalized.isEmpty()) return
        if (!state.watchlistFeatureEnabled) {
            publish(state.copy(message = AppMessages.NAMES_OFF))
            return
        }
        followWanted[normalized] = on
        publish(state.copy(watchlist = withFollow(state.watchlist, normalized, on)))
        if (!followSyncing.add(normalized)) return
        viewModelScope.launch {
            try {
                while (true) {
                    val want = followWanted[normalized] ?: break
                    var items: List<String>? = null
                    val error = runAuthorizedWithRefresh {
                        val token = requireTokens().accessToken
                        items = if (want) {
                            client.addWatchlistTicker(state.apiBaseUrl, token, normalized)
                        } else {
                            client.removeWatchlistTicker(state.apiBaseUrl, token, normalized)
                        }
                    }
                    val result = items
                    if (error != null || result == null) {
                        followWanted.remove(normalized)
                        publish(state.copy(message = error?.let(::toMessage) ?: AppMessages.LOAD_FAILED))
                        // The bookmark showed a state the server never took: read back what it holds (signed in only).
                        if (state.tokens != null) refreshWatchlist(thenSnapshots = false)
                        break
                    }
                    if (followWanted[normalized] != want) continue // tapped again meanwhile: sync the newer wish
                    followWanted.remove(normalized)
                    publish(
                        state.copy(
                            watchlist = result,
                            message = if (want) NamesCopy.added(normalized) else NamesCopy.removed(normalized),
                            researchSettings = stored(
                                state.researchSettings.let { if (want) it.with(normalized) else it.without(normalized) }
                            )
                        )
                    )
                    trackEvent(
                        if (want) "watchlist_ticker_added" else "watchlist_ticker_removed",
                        mapOf("ticker" to normalized, "watchlist_size" to result.size)
                    )
                    refreshMonitorSnapshots()
                    refreshToday()
                    break
                }
            } finally {
                followSyncing.remove(normalized)
            }
        }
    }

    /** The next [UiState.watchlistAddFailure]: an unknown ticker says so. */
    private fun addFailureFor(ticker: String, error: Throwable): AddFailure {
        val api = error as? ProductApiException
        val message = when {
            api?.code == 404 || api?.code == 422 -> NamesCopy.unknownTicker(ticker)
            api != null -> api.message
            error is IOException -> AppMessages.NO_CONNECTION
            else -> AppMessages.UNEXPECTED
        }
        return AddFailure(ticker, message, (state.watchlistAddFailure?.seq ?: 0) + 1)
    }

    /** The next [UiState.watchlistRemoveFailure] for [ticker] (a new sequence number, so a repeat is a new signal). */
    private fun removeFailureFor(ticker: String): RemoveFailure =
        RemoveFailure(ticker, (state.watchlistRemoveFailure?.seq ?: 0) + 1)

    fun refreshAlertLedger() {
        state.tokens ?: return
        inboxInFlight++
        publish(state.copy(isInboxRefreshing = true))
        viewModelScope.launch {
          try {
            val error = runAuthorizedWithRefresh {
                // requireTokens(), not the tokens captured above: after a token refresh the retry needs the new one.
                val alerts = client.getAlertLedger(
                    state.apiBaseUrl,
                    requireTokens().accessToken
                )
                publish(
                    state.copy(
                        alertLedger = alerts,
                        inboxError = null,
                        inboxLoadError = null,
                        inboxLoaded = true
                    )
                )
                refreshHeldNameDetail()
            }
            if (error != null) {
                // The ledger feeds Today's alerts, the Names board and Inbox.
                tabFreshness.invalidate(ShellTab.Today, ShellTab.Names, ShellTab.Inbox)
                val message = toMessage(error)
                publish(
                    state.copy(
                        inboxError = message,
                        inboxLoadError = message,
                        inboxErrorSeq = state.inboxErrorSeq + 1,
                        inboxLoaded = true
                    )
                )
            }
          } finally {
            inboxInFlight = (inboxInFlight - 1).coerceAtLeast(0)
            publish(state.copy(isInboxRefreshing = inboxInFlight > 0))
          }
        }
    }

    fun refreshMonitorSnapshots() {
        state.tokens ?: return
        boardStarted()
        viewModelScope.launch {
          try {
            val error = runAuthorizedWithRefresh {
                val snapshots = client.getMonitorSnapshots(
                    state.apiBaseUrl,
                    requireTokens().accessToken
                )
                publish(state.copy(monitorSnapshots = snapshots))
                // 5.5: every board refresh appends to the 90-day history; deltas compare to the last Names visit.
                runCatchingNonCancellation { cacheStore.appendSnapshotHistory(snapshots) }
                val deltas = computeSnapshotDeltas(snapshots, state.lastNamesVisitAtMs)
                publish(state.copy(snapshotDeltas = deltas))
                // The weekly digest's state changes: each reading against the one at or before a week ago, else against
                // this phone's first reading when it is from an earlier day (the digest then says "since" its day).
                val startOfToday = java.time.LocalDate.now().atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
                val weekly = computeSnapshotDeltas(snapshots, System.currentTimeMillis() - WEEK_MS, oldestBeforeMs = startOfToday).values
                publish(state.copy(weeklyStateChanges = weekly.toList().takeIf { list -> list.any { it.previous != null } }))
                refreshHeldNameDetail()
                // Prices are extra: a failed or missing price list never fails the board (rows just show no price).
                val prices = runCatchingNonCancellation {
                    client.getWatchlistPrices(state.apiBaseUrl, requireTokens().accessToken)
                }.getOrNull()
                if (prices != null) publish(state.copy(namePrices = prices.prices, watchlistCompanies = prices.companies))
                loadScores()
            }
            if (error != null) tabFreshness.invalidate(ShellTab.Today, ShellTab.Names)
          } finally {
            boardFinished()
          }
        }
    }

    /**
     * The scores of the followed companies. One whose reports the server has not read yet is opened there, one after the
     * other, which reads them; so a list imported today has all its scores a little later. A failure only leaves a row
     * without its score until the next refresh.
     */
    private fun loadScores() {
        if (scoresJob?.isActive == true) return
        scoresJob = viewModelScope.launch {
            var pending = emptyList<String>()
            runAuthorizedWithRefresh {
                val board = client.getWatchlistScores(state.apiBaseUrl, requireTokens().accessToken)
                publish(state.copy(companyScores = state.companyScores + board.scores))
                pending = board.pending
            }
            for (symbol in pending) {
                // Tokens gone: the data of this phone was deleted meanwhile.
                if (state.tokens == null) return@launch
                if (state.watchlist.none { it.equals(symbol, ignoreCase = true) }) continue
                val error = runAuthorizedWithRefresh {
                    keepScore(symbol, client.getCompany(state.apiBaseUrl, requireTokens().accessToken, symbol))
                }
                if (error != null && (error as? ProductApiException)?.code != 404) return@launch
            }
        }
    }

    private fun keepScore(symbol: String, facts: CompanyFactsView) {
        val score = facts.score ?: return
        publish(state.copy(companyScores = state.companyScores + (symbol.uppercase() to score)))
    }

    private fun boardStarted() {
        boardInFlight++
        if (!state.isBoardRefreshing) publish(state.copy(isBoardRefreshing = true))
    }

    private fun boardFinished() {
        boardInFlight = (boardInFlight - 1).coerceAtLeast(0)
        if (boardInFlight == 0) publish(state.copy(isBoardRefreshing = false))
    }

    private suspend fun pollDeepDiveJob(jobId: String) {
        val current = currentCoroutineContext()[Job]
        // One poll at a time: an older poll still running (it should not be; see decideDeepDiveStart) stops here.
        deepDivePoll?.takeIf { it !== current && it.isActive }?.cancel()
        deepDivePoll = current
        val build = state.deepDiveBuild
        // Up to 6 minutes at a 2 s interval: a cloud runner needs a few minutes to start and finish.
        repeat(DEEP_DIVE_MAX_POLLS) {
            // A moment without a connection says nothing about the job, which goes on on the server.
            val status = untilAnswered { client.getJobStatus(state.apiBaseUrl, requireTokens().accessToken, jobId) }
            if (activeDeepDiveJobId != jobId) return
            publish(state.copy(jobStatus = status.status))
            when (status.status) {
                "complete" -> {
                    val reportId = status.reportId
                    if (!reportId.isNullOrBlank()) {
                        val readyAt = SystemClock.elapsedRealtime()
                        if (!endDeepDiveJob(jobId)) return
                        val report = untilAnswered {
                            client.getDeepDiveReport(state.apiBaseUrl, requireTokens().accessToken, reportId)
                        }
                        val note = openNote(report.reportId).note
                        cacheStore.cacheDeepDive(report, notePinned = !note?.content.isNullOrBlank())
                        cacheReportExtras(report, note)
                        // Someone who watches the build sees the globe become the seal before the report opens.
                        if (navigator.tabTop.destination is Destination.DeepDiveRunning) {
                            delay(GlobeTokens.SEAL_SHOWN - (SystemClock.elapsedRealtime() - readyAt))
                        }
                        // The running entry becomes the report (4.5), wherever it is on the stacks. When the user
                        // backed out of it (5.14), the snackbar offers Open instead.
                        val replaced = navigator.replaceWhere(
                            Destination.Report(report.reportId, report.ticker)
                        ) { destination ->
                            destination is Destination.DeepDiveRunning && (build == null || destination.dive == build)
                        }
                        publish(
                            state.copy(
                                isDeepDiveRunning = false,
                                deepDiveReport = report,
                                deepDiveLoadedFromCache = false,
                                reportNote = note,
                                reportNoteDraft = draftOf(report.reportId, note),
                                isSavingNote = false,
                                convictionTimeline = emptyList(),
                                convictionTimelineError = null,
                                oppositeCase = null,
                                oppositeCaseError = null,
                                isGeneratingOppositeCase = false,
                                scenarioResult = null,
                                isRunningScenario = false,
                                message = DEEP_DIVE_READY_MESSAGE,
                                messageAction = if (replaced == 0) {
                                    MessageAction.OpenReport(DEEP_DIVE_READY_MESSAGE, report.reportId, report.ticker)
                                } else {
                                    null
                                },
                                deepDiveError = null
                            )
                        )
                        val tickerSafe = report.ticker ?: "unknown"
                        sessionStore.saveLastViewedReport(report.reportId, tickerSafe, "DEEP_DIVE")
                        publish(
                            state.copy(
                                lastViewedReport = sessionStore.getLastViewedReport(),
                                reportOpenedAtMs = sessionStore.markReportOpened(report.reportId)
                            )
                        )
                        refreshReportHistory()
                        refreshMonitorSnapshots()
                        refreshConvictionForReport(report)
                        trackEvent(
                            "deep_dive_viewed",
                            mapOf(
                                "report_id" to report.reportId,
                                "ticker" to tickerSafe
                            )
                        )
                        trackEvent(
                            "report_opened",
                            mapOf(
                                "report_id" to report.reportId,
                                "source" to "deep_dive_complete"
                            )
                        )
                        return
                    }
                }
                "failed" -> {
                    if (!endDeepDiveJob(jobId)) return
                    val failureMessage = status.errorMessage ?: AppMessages.DEEP_DIVE_FAILED
                    publish(
                        state.copy(
                            isDeepDiveRunning = false,
                            message = failureMessage,
                            deepDiveError = failureMessage
                        )
                    )
                    return
                }
            }
            delay(DEEP_DIVE_POLL_INTERVAL_MS)
        }
        if (!endDeepDiveJob(jobId)) return
        publish(
            state.copy(
                isDeepDiveRunning = false,
                message = AppMessages.DEEP_DIVE_TIMED_OUT,
                deepDiveError = AppMessages.DEEP_DIVE_TIMED_OUT
            )
        )
    }

    /**
     * Runs [block] with a token refresh on 401; errors become a message. No global loading flag:
     * callers set their own ([onDone] runs on success, failure and cancellation; [onError] after a failure).
     */
    private fun withAuthorizedCall(
        onDone: () -> Unit = {},
        onError: (Throwable) -> Unit = {},
        block: suspend () -> Unit
    ) {
        viewModelScope.launch {
          try {
            publish(state.copy(message = null))
            val error = runAuthorizedWithRefresh(block)
            if (error != null) {
                publish(state.copy(message = toMessage(error)))
                onError(error)
            }
          } finally {
            onDone()
          }
        }
    }

    /** [runAuthorizedWithRefresh] for a call with an answer: throws what went wrong. */
    private suspend fun <T : Any> authorized(call: suspend () -> T): T {
        var answer: T? = null
        runAuthorizedWithRefresh { answer = call() }?.let { throw it }
        return checkNotNull(answer)
    }

    private suspend fun runAuthorizedWithRefresh(block: suspend () -> Unit): Throwable? {
        return runCatching {
            block()
        }.recoverCatching { error ->
            if (error is CancellationException) {
                throw error
            }
            if (error is ProductApiException && error.code == 401) {
                if (tryRefreshToken()) {
                    block()
                } else {
                    // Another load that failed with this one may have cleared the session already.
                    if (state.tokens != null) {
                        clearLocalSession(AppMessages.SESSION_EXPIRED)
                        ensureIdentity()
                    }
                    throw ProductApiException(401, AppMessages.SESSION_EXPIRED)
                }
            } else {
                throw error
            }
        }.exceptionOrNull().also { error ->
            // A cancelled coroutine (screen closed, newer refresh started) is not an error to show.
            if (error is CancellationException) {
                throw error
            }
        }
    }

    private fun isDeviceOnline(): Boolean = runCatching {
        val connectivity = getApplication<Application>()
            .getSystemService(ConnectivityManager::class.java) ?: return@runCatching true
        val capabilities = connectivity.getNetworkCapabilities(connectivity.activeNetwork)
            ?: return@runCatching false
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }.getOrDefault(true)

    /**
     * Forgets everything this phone holds for its ID (names, notes, reports, tokens). The caller goes on with another
     * ID, or with none.
     */
    private suspend fun clearLocalSession(message: String?) {
        PrefetchScheduler.cancel(getApplication<Application>().applicationContext)
        // Stop a background summary read first, so it can't write the old account's summaries back after the clear.
        summaryRefetchJob?.cancelAndJoin()
        summaryRefetchJob = null
        summaryRefetchFailed.clear()
        reportNotesJob?.cancelAndJoin()
        reportNotesJob = null
        reportNotesAsked.clear()
        checks.clear()
        autopsies.clear()
        whatChanged.clear()
        noteKeeper.clear()
        savedTrails.clear()
        savedNotes = emptyList()
        toldNoteWaits = false
        cacheStore.clearAll()
        todayJob?.cancel()
        storiesJob?.cancel()
        todayStore.clear()
        todayRecord = TodayRecord()
        DateReminders.cancelAll(getApplication<Application>())
        sessionStore.clearLastViewedReport()
        sessionStore.clearReportOpens()
        openedByPerson.clear()
        // Also ends a run of [followQuietly] that is still going: it was for the data that is gone.
        deepDiveFollowTried.clear()
        sessionStore.clearResearchSettings()
        sessionStore.clearTokens()
        deepDivePoll?.cancel()
        activeDeepDiveJobId = null
        clearDeepDiveInFlight()
        sessionStore.clearVisitMarkers()
        sessionStore.saveRecentSearches(emptyList())
        tabFreshness.clear()
        navigator.reset()
        val hasSeenWelcome = sessionStore.hasSeenWelcome()
        publish(
            state.copy(
                showWelcome = !hasSeenWelcome,
                tokens = null,
                recoveryCode = null,
                recoveryCodeBackedUp = false,
                setup = SetupState.Working,
                tickers = emptyList(),
                tickersQuery = null,
                selectedTicker = null,
                deepDiveReport = null,
                deepDiveLoadedFromCache = false,
                reportNote = null,
                reportNoteDraft = "",
                isSavingNote = false,
                convictionTimeline = emptyList(),
                convictionTimelineError = null,
                convictionInsights = emptyList(),
                convictionInsightsError = null,
                oppositeCase = null,
                oppositeCaseError = null,
                isGeneratingOppositeCase = false,
                scenarioStressTemplates = emptyList(),
                selectedScenarioStressId = null,
                scenarioStressRun = null,
                scenarioStressTemplatesError = null,
                scenarioStressRunError = null,
                isLoadingScenarioStressTemplates = false,
                isRunningScenarioStress = false,
                scenarioResult = null,
                isRunningScenario = false,
                today = null,
                todayFailed = false,
                todayReminders = emptySet(),
                todayMemory = TodayMemory(),
                stories = null,
                storiesFailed = false,
                storiesSeen = emptySet(),
                pulseReport = null,
                pulseLoadedFromCache = false,
                pulseError = null,
                sentimentCurrent = null,
                sentimentHistory = emptyList(),
                sentimentRangeDays = 30,
                sentimentError = null,
                alertLedger = emptyList(),
                inboxError = null,
                monitorSnapshots = emptyList(),
                namePrices = emptyMap(),
                companyScores = emptyMap(),
                watchlistCompanies = emptyMap(),
                warRoom = null,
                warRoomError = null,
                deepDiveError = null,
                watchlist = emptyList(),
                reportHistory = emptyList(),
                watchlistLoaded = false,
                reportHistoryLoaded = false,
                watchlistLoadError = null,
                historyLoadError = null,
                watchlistRemoveFailure = null,
                watchlistAddFailure = null,
                notificationPreferences = defaultNotificationPreferences(),
                notificationPreferencesLoaded = false,
                lastViewedReport = null,
                reportOpenedAtMs = emptyMap(),
                jobStatus = null,
                watchlistFeatureEnabled = true,
                userProfile = null,
                isDeepDiveRunning = false,
                deepDiveBuildTicker = null,
                deepDiveBuildPeriod = null,
                deepDivePeriods = null,
                deepDiveOffer = null,
                deepDiveRestore = null,
                wouldPay = null,
                isOpeningReport = false,
                lastInboxVisitAtMs = 0L,
                lastNamesVisitAtMs = 0L,
                snapshotDeltas = emptyMap(),
                nameDetail = null,
                notesTrails = emptyMap(),
                allNotes = emptyList(),
                compareReports = null,
                compareNames = null,
                comparePeriods = emptyMap(),
                researchSettings = ResearchSettings(),
                dcfCompany = null,
                searchResults = null,
                pulseFailureKind = null,
                isExportingPulse = false,
                pulseExportDoneAt = null,
                inboxLoadError = null,
                inboxLoaded = false,
                reportSummaries = emptyMap(),
                weeklyStateChanges = null,
                recentSearches = emptyList(),
                message = message
            )
        )
    }

    /**
     * New tokens after a 401: true when the session goes on, false when this phone's ID is gone. No connection or a
     * busy server is thrown, never false: the session and what the phone holds stay.
     */
    private suspend fun tryRefreshToken(): Boolean {
        val expired = state.tokens ?: return false
        return sessionTokens.renew(expired)
    }

    private fun refreshNotificationPreferences() {
        val tokens = state.tokens ?: return
        viewModelScope.launch {
            val error = runAuthorizedWithRefresh {
                val preferences = client.getNotificationPreferences(
                    state.apiBaseUrl,
                    tokens.accessToken
                )
                publish(
                    state.copy(
                        notificationPreferences = mergeNotificationPreferences(preferences),
                        notificationPreferencesLoaded = true
                    )
                )
            }

            if (error != null) {
                return@launch
            }
        }
    }

    private suspend fun syncPushToken() {
        val tokens = state.tokens ?: return
        if (!state.notificationsEnabled) {
            runCatching {
                client.updateDeviceToken(
                    state.apiBaseUrl,
                    tokens.accessToken,
                    null,
                    sessionStore.getInstallationId()
                )
            }
            return
        }

        val firebaseToken = runCatching {
            FirebaseMessaging.getInstance().token.await()
        }.getOrNull()

        if (firebaseToken.isNullOrBlank()) {
            return
        }

        runCatching {
            client.updateDeviceToken(
                state.apiBaseUrl,
                tokens.accessToken,
                firebaseToken,
                sessionStore.getInstallationId()
            )
        }
    }

    private fun refreshUserProfile() {
        withAuthorizedCall {
            val profile = client.getUserProfile(state.apiBaseUrl, requireTokens().accessToken)
            // Links events from before the ID (installation id) to it, for retention.
            trackEvent("\$identify", mapOf("\$anon_distinct_id" to installationDistinctId))
            publish(state.copy(userProfile = profile))
        }
    }

    private fun Destination.isYouEntry(): Boolean = this == Destination.You || this is Destination.YouPage

    private fun refreshFeatureFlags() {
        viewModelScope.launch {
            val value = runCatching { telemetry.fetchWatchlistFlag(distinctId()) }.getOrNull()
            if (value != null) {
                publish(
                    state.copy(
                        watchlistFeatureEnabled = value
                    )
                )
            }
        }
    }

    private fun trackEvent(event: String, properties: Map<String, Any?> = emptyMap()) {
        viewModelScope.launch {
            runCatching {
                telemetry.capture(
                    event = event,
                    distinctId = distinctId(),
                    properties = properties
                )
            }
        }
    }

    private fun distinctId(): String {
        val authDistinctId = parseJwtSubject(state.tokens?.accessToken)
        return authDistinctId ?: installationDistinctId
    }

    private fun parseJwtSubject(token: String?): String? {
        if (token.isNullOrBlank()) {
            return null
        }
        val parts = token.split("\\.".toRegex())
        if (parts.size != 3) {
            return null
        }
        return runCatching {
            val decoded = Base64.decode(parts[1], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
            val payload = JSONObject(String(decoded, Charsets.UTF_8))
            payload.optString("sub").ifBlank { null }
        }.getOrNull()
    }

    private fun requireTokens(): AuthTokens =
        state.tokens ?: throw ProductApiException(401, "Authentication required.")

    private fun toMessage(error: Throwable): String {
        trackApiError(error)
        return RefreshFailure.messageFor(error)
    }

    private fun rememberPulse(pulse: PulseReportView, fallbackDate: String? = null) {
        val referenceDate = fallbackDate ?: pulse.generatedAt.take(10)
        sessionStore.saveLastViewedReport(
            reportId = pulse.reportId,
            label = "Morning Pulse",
            type = "PULSE",
            referenceDate = referenceDate
        )
        publish(state.copy(lastViewedReport = sessionStore.getLastViewedReport()))
    }

    private fun publish(newState: UiState) {
        val before = state
        state = newState
        // The lists of the server, for a start without a connection.
        if (newState.watchlistLoaded && newState.watchlist != before.watchlist) todayStore.saveCompanies(newState.watchlist)
        if (newState.reportHistoryLoaded && newState.reportHistory != before.reportHistory) todayStore.saveReports(newState.reportHistory)
        observer?.invoke(state)
    }

    private fun replaceAlertLedgerItem(updated: AlertLedgerItemView): List<AlertLedgerItemView> {
        val existing = state.alertLedger
        if (existing.none { it.id == updated.id }) {
            return listOf(updated) + existing
        }
        return existing.map { item ->
            if (item.id == updated.id) updated else item
        }
    }

    private fun mergeNotificationPreferences(
        fetched: List<NotificationPreferenceView>
    ): List<NotificationPreferenceView> {
        val byType = fetched.associateBy { it.type.trim() }
        return defaultNotificationPreferences().map { default -> byType[default.type] ?: default }
    }

    private fun normalizeMacroStressRange(days: Int): Int =
        MacroStressModels.normalizeRange(days)

    private fun trackApiError(error: Throwable) {
        val apiError = error as? ProductApiException
        viewModelScope.launch {
            runCatching {
                telemetry.capture(
                    event = "api_error",
                    distinctId = distinctId(),
                    properties = mapOf(
                        "http_code" to apiError?.code,
                        "error_code" to apiError?.errorCode,
                        "message" to (error.message ?: error::class.java.simpleName)
                    )
                )
            }
        }
    }

    // =====================================================================================================
    // Navigation (DESIGN-DIRECTION 4.5, 5.5): the ViewModel owns the stacks, so an intent moves the stack and
    // loads its data in one place. `ThesisShell` calls these through [ShellActions].
    // =====================================================================================================

    /** A notification, App Link or launcher shortcut (see [DeepLinkRouter.route]). Ignored while logged out. */
    fun applyLaunchTarget(target: LaunchTarget) {
        if (state.tokens == null) return
        val route = DeepLinkRouter.route(target) ?: return
        // A notification or link means the server has something new: refetch the landing tab even when its data is
        // under five minutes old (the 5-minute rule is for tab switches; 5.5 keeps deep links as they were).
        applyRoute(route, forceRefresh = true) { tab ->
            trackPushDeepLinkLanded(
                targetTab = tab,
                notificationType = target.notificationType,
                ticker = target.ticker,
                alertId = target.alertId,
                warRoomId = target.warRoomId,
                scenarioId = target.scenarioId,
                scenarioRunId = target.scenarioRunId
            )
        }
    }

    private fun applyRoute(route: NavRoute, forceRefresh: Boolean = false, onLanded: (String) -> Unit = {}) {
        val previousTab = navigator.currentTab
        // The tab refresh runs before the route's own loads, so a dated Pulse load below cancels a "latest" refresh
        // (5.5 race fix) and never the other way round. A route that opens a Pulse loads it itself.
        val opensPulse = route.actions.any { it is RouteAction.OpenPulse }
        // Entries the route pops (a dated Pulse under the landing tab) are undone like a back; a route that loads
        // the Pulse itself replaces the shared Pulse anyway.
        navigator.apply(route, onRemoved = { removed ->
            if (!opensPulse || removed.destination !is Destination.Pulse) onEntryPopped(removed)
        })
        noteTabLeft(previousTab, navigator.currentTab)
        route.tab?.let { refreshTab(it, force = forceRefresh, skipPulse = opensPulse) }
        if (route.modal is Destination.You) refreshYou()
        // The page may still be held with the numbers from before the results the alert is about.
        (route.push as? Destination.Name)?.takeIf { it.anchor == Destination.Name.ANCHOR_CHECKS }
            ?.let { checks.load(it.ticker.trim().uppercase()) }
        route.actions.forEach { action ->
            when (action) {
                is RouteAction.OpenPulse -> openPulseFromNotification(action.date)
                is RouteAction.OpenWeeklyDigest -> openWeeklyDigest(action.fromPush)
                is RouteAction.OpenWarRoom -> openWarRoom(action.warRoomId)
                is RouteAction.OpenScenarioRun -> openScenarioStressRun(action.runId, action.scenarioId)
                is RouteAction.SelectScenario -> selectScenarioStressTemplate(action.scenarioId)
                is RouteAction.OpenReport -> openHistoryReport(action.reportId)
                is RouteAction.SelectTicker -> selectTicker(action.ticker)
                is RouteAction.LoadPeriods -> loadPeriods(action.ticker)
                is RouteAction.TrackLanded -> onLanded(action.tab)
            }
        }
    }

    /** Leaving Names or Inbox moves its "since your last visit" marker, and Today's visits run by it (client-only). */
    private fun noteTabLeft(from: ShellTab, to: ShellTab) {
        if (from == to) return
        if (to == ShellTab.Today) keepToday { it.come(Instant.now()) }
        val now = System.currentTimeMillis()
        when (from) {
            ShellTab.Today -> keepToday { it.leave(state.today, Instant.now()) }
            ShellTab.Inbox -> {
                sessionStore.saveLastInboxVisitAtMs(now)
                publish(state.copy(lastInboxVisitAtMs = now))
            }
            ShellTab.Names -> {
                sessionStore.saveLastNamesVisitAtMs(now)
                publish(state.copy(lastNamesVisitAtMs = now))
            }
            // The Research ticker field is for this visit only: leaving the tab clears it (phone test D-12). A build
            // carries its own ticker (DeepDiveRunning), so nothing running reads the field.
            ShellTab.Research -> if (!state.selectedTicker.isNullOrEmpty()) publish(state.copy(selectedTicker = null))
            else -> Unit
        }
    }

    /**
     * Undo work tied to an entry that left the stacks: by back, a tab reselect, a route or a jump to a tab's root.
     */
    private fun onEntryPopped(entry: NavEntry) {
        when (val destination = entry.destination) {
            // A past Pulse replaced the shared Pulse; once it is gone the latest issue comes back (once, even when
            // several dated entries leave together).
            is Destination.Pulse -> if (destination.date != null && pulseRequestedDate != null) refreshPulse()
            else -> Unit
        }
    }

    override fun onSelectTab(tab: ShellTab) {
        val previous = navigator.currentTab
        navigator.selectTab(tab, ::onEntryPopped)
        noteTabLeft(previous, tab)
        refreshTab(tab, force = false)
    }

    override fun onBack(): Boolean {
        // Back from another tab's root switches to Today: that leaves Names or Inbox, so move its marker.
        val previousTab = navigator.currentTab
        val handled = navigator.back(::onEntryPopped)
        noteTabLeft(previousTab, navigator.currentTab)
        return handled
    }

    override fun onOpenYou() {
        if (navigator.modalStack.lastOrNull()?.destination != Destination.You) navigator.openModal(Destination.You)
        refreshYou()
    }

    override fun onOpenSearch() {
        if (navigator.modalStack.lastOrNull()?.destination != Destination.Search) navigator.openModal(Destination.Search)
    }

    override fun onCloseModal() {
        navigator.closeModals()
    }

    override fun onOpenAlert(alert: AlertLedgerItemView) {
        applyRoute(DeepLinkRouter.routeAlert(alert))
    }

    override fun onOpenReport(reportId: String, ticker: String?) {
        navigator.closeModals()
        // Phone test D-11: fast taps on "Open report" stacked 2-3 copies. A second tap while that report is already
        // the tab's top entry is ignored (no second push, no second load).
        if (isReportOnTop(reportId)) return
        val report = Destination.Report(reportId, reportTicker(reportId, ticker))
        // "Open" on a period the person already has: the report takes the place of the question.
        if (navigator.tabTop.destination is Destination.DeepDivePick) navigator.replaceTop(report) else navigator.push(report)
        openHistoryReport(reportId)
    }

    /**
     * True when the current tab's top entry is already [reportId] and it is shown or on its way (a repeat tap). A
     * report entry whose open failed is not: opening it again reloads it.
     */
    private fun isReportOnTop(reportId: String): Boolean {
        if (navigator.modalStack.isNotEmpty()) return false
        val top = navigator.tabTop.destination as? Destination.Report ?: return false
        if (top.reportId != reportId) return false
        return state.isOpeningReport || state.deepDiveReport?.reportId == reportId
    }

    /**
     * The ticker a Report entry opens under: the caller's, else the history's (or the open report's) for that id. With
     * it the entry opens under the ReportOpeningBar and keeps one chrome when the report lands (5.13); without it the
     * bar would swap from the shell's Back bar to the report's.
     */
    private fun reportTicker(reportId: String, ticker: String?): String? =
        (
            ticker
                ?: state.reportHistory.firstOrNull { it.reportId == reportId }?.ticker
                ?: state.deepDiveReport?.takeIf { it.reportId == reportId }?.ticker
            )?.trim()?.uppercase()?.ifBlank { null }

    override fun onEnsureReport(reportId: String) {
        if (state.deepDiveReport?.reportId != reportId) openHistoryReport(reportId, byPerson = false)
    }

    override fun onEnsurePulse(date: String?) {
        if (!pulseEntryNeedsLoad(date, pulseRequestedDate)) return
        // An undated entry shows the latest issue: a past day opened elsewhere (Research history) must not stand in.
        val day = date?.trim()?.ifBlank { null }
        if (day == null) refreshPulse() else loadPulseByDate(day)
    }

    override fun onReloadPulse(date: String) = loadPulseByDate(date)

    override fun onRunDeepDive(ticker: String) {
        val symbol = ticker.trim().uppercase()
        if (symbol.isBlank()) {
            publish(state.copy(message = AppMessages.ENTER_TICKER))
            return
        }
        navigator.closeModals()
        val pick = Destination.DeepDivePick(symbol)
        // A double tap during the push.
        if (navigator.tabTop.destination == pick) return
        navigator.push(pick)
        loadPeriods(symbol)
    }

    override fun onEnsurePeriods(ticker: String) {
        val held = state.deepDivePeriods?.takeIf { it.ticker == ticker }
        if (held == null || held.choices?.quartersUnread == true) loadPeriods(ticker)
    }

    override fun onRetryPeriods(ticker: String) = loadPeriods(ticker)

    /** The years and quarters to pick from. A whole list held for this company stays on screen while it loads again. */
    private fun loadPeriods(ticker: String) {
        val held = state.deepDivePeriods?.takeIf { it.ticker == ticker }?.choices
        val loading = PeriodsState(ticker, held?.takeIf { !it.quartersUnread })
        publish(state.copy(deepDivePeriods = loading))
        periodsJob?.cancel()
        periodsJob = viewModelScope.launch {
            var choices: PeriodChoices? = null
            val error = runAuthorizedWithRefresh {
                choices = client.getDeepDivePeriods(state.apiBaseUrl, requireTokens().accessToken, ticker)
            }
            if (state.deepDivePeriods?.ticker == ticker) {
                publish(state.copy(deepDivePeriods = loading.after(choices, error)))
            }
        }
    }

    override fun onStartDeepDive(dive: DeepDiveKey) = startOrShowDeepDive(dive)

    override fun onRetryDeepDive(dive: DeepDiveKey) = startOrShowDeepDive(dive)

    /**
     * Starts [dive], or shows the build already running (one at a time, see [decideDeepDiveStart]): a double tap, a Run
     * after backing out of a running build or a Retry never start a second job. Its running entry takes the place of
     * the picker or of a failed entry; from anywhere else it is pushed.
     */
    private fun startOrShowDeepDive(dive: DeepDiveKey) {
        navigator.closeModals()
        val decision = decideDeepDiveStart(
            requested = dive,
            isRunning = state.isDeepDiveRunning,
            running = state.deepDiveBuild,
            top = navigator.tabTop.destination
        )
        when (decision) {
            is DeepDiveStartDecision.Start -> {
                selectTicker(dive.ticker)
                val running = Destination.DeepDiveRunning(dive.ticker, dive.period)
                val top = navigator.tabTop.destination
                if (top is Destination.DeepDiveRunning || top is Destination.DeepDivePick) {
                    navigator.replaceTop(running)
                } else {
                    navigator.push(running)
                }
                runDeepDive(dive)
            }
            is DeepDiveStartDecision.ShowRunning -> {
                val running = Destination.DeepDiveRunning(decision.running.ticker, decision.running.period)
                when {
                    decision.alreadyShowing -> Unit
                    decision.replaceTop -> navigator.replaceTop(running)
                    else -> navigator.push(running)
                }
                decision.message?.let { publish(state.copy(message = it)) }
            }
        }
    }

    override fun onOpenResearchFor(ticker: String) {
        selectTicker(ticker)
        onSelectTab(ShellTab.Research)
        navigator.popToRoot(ShellTab.Research, ::onEntryPopped)
    }

    override fun onOpenHistory() {
        navigator.push(Destination.History())
        refreshReportHistory()
    }

    override fun onOpenHistoryItem(item: ReportHistoryItem) {
        if (item.type == "deep_dive") onOpenReport(item.reportId, item.ticker) else onOpenPulse(item.createdAt.take(10))
    }

    override fun onOpenPulse(date: String?) {
        val day = date?.trim()?.ifBlank { null }
        navigator.closeModals()
        navigator.push(Destination.Pulse(day))
        if (day != null) loadPulseByDate(day, rememberAsLastViewed = true)
    }

    override fun onOpenMacroStress() {
        navigator.push(Destination.MacroStress)
        openMacroStressDashboard()
    }

    override fun onOpenWeeklyDigest(date: String?) {
        navigator.push(Destination.WeeklyDigest(date))
        openWeeklyDigest(fromPush = false)
    }

    override fun onOpenWarRoom(warRoomId: String) {
        navigator.push(Destination.WarRoom(warRoomId))
        openWarRoom(warRoomId)
    }

    override fun onEnsureWarRoom(warRoomId: String) {
        if (state.warRoom?.warRoomId != warRoomId && !state.isWarRoomLoading) openWarRoom(warRoomId)
    }

    override fun onOpenScenarioStress(ticker: String?) {
        navigator.push(Destination.ScenarioStress(ticker = ticker?.trim()?.uppercase()?.ifBlank { null }))
        maybeRefreshScenarioStressTemplates()
    }

    override fun onEnsureScenarioStress(runId: String?, scenarioId: String?) {
        if (state.scenarioStressTemplates.isEmpty() && !state.isLoadingScenarioStressTemplates) {
            refreshScenarioStressTemplates()
        }
        val run = runId?.trim()?.ifBlank { null } ?: return
        if (state.scenarioStressRun?.run?.scenarioRunId != run && !state.isRunningScenarioStress) {
            openScenarioStressRun(run, scenarioId)
        }
    }

    override fun onOpenName(ticker: String) = onOpenNameIn(ticker, null, null)

    override fun onOpenNameIn(ticker: String, pagerScope: String?, anchor: String?) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        // From Search (modal): the Name opens on the tab under it.
        navigator.closeModals()
        navigator.push(Destination.Name(symbol, pagerScope, anchor))
        openName(symbol)
    }

    override fun onPageName(ticker: String, pagerScope: String?) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        if (navigator.tabTop.destination is Destination.Name) {
            navigator.replaceTop(Destination.Name(symbol, pagerScope))
        } else {
            navigator.push(Destination.Name(symbol, pagerScope))
        }
        openName(symbol)
    }

    override fun onEnsureName(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        val held = state.nameDetail
        // Another name, or none: load it. The held name keeps its page when Name comes back on top (no reload, no
        // notes blink): refreshHeldNameDetail rebuilds it from what arrived while no Name page held it, and opens
        // it again only when its report is now known but not read yet.
        if (held == null || held.ticker != symbol) {
            openName(symbol)
        } else {
            checks.loadIfOld(symbol)
            market.load(symbol)
            loadWhatChanged(symbol)
            refreshHeldNameDetail()
        }
    }

    override fun onOpenCompareNames(tickers: List<String>) {
        val picks = ComparePick.list(tickers).map { it.key }
        if (picks.isEmpty()) return
        // Research opens Compare on the last comparison.
        if (picks.size >= 2) onSetResearch(state.researchSettings.copy(compareTickers = picks))
        navigator.closeModals()
        navigator.push(Destination.CompareNames(picks))
        loadCompareNames(picks)
    }

    override fun onOpenResearchSetup(use: String, tickers: List<String>) {
        navigator.push(Destination.ResearchSetup(use, tickers))
    }

    override fun onSetResearch(value: ResearchSettings) {
        if (value == state.researchSettings) return
        publish(state.copy(researchSettings = stored(value)))
    }

    /** [value], saved on the phone when it differs from what is there; the caller publishes it. */
    private fun stored(value: ResearchSettings): ResearchSettings =
        value.also { if (it != state.researchSettings) sessionStore.saveResearchSettings(it) }

    override fun onOpenDcf(ticker: String?) {
        val symbol = ticker?.trim()?.uppercase()?.ifBlank { null }
        navigator.closeModals()
        // The calculator is one page: another company takes its place, so Back always leaves the tool.
        if (navigator.tabTop.destination is Destination.Dcf) {
            navigator.replaceTop(Destination.Dcf(symbol))
        } else {
            navigator.push(Destination.Dcf(symbol))
        }
        if (symbol != null) {
            onSetResearch(state.researchSettings.copy(dcfTicker = symbol))
            loadDcf(symbol)
        }
    }

    override fun onEnsureDcf(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        val held = state.dcfCompany
        if (held == null || held.ticker != symbol || held.error != null) loadDcf(symbol)
    }

    override fun onOpenAutopsy(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        navigator.closeModals()
        navigator.push(Destination.Autopsy(symbol))
        autopsies.load(symbol)
    }

    override fun onEnsureAutopsy(ticker: String, again: Boolean) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        val held = autopsies.page
        if (again || held == null || held.ticker != symbol || held.load == CompanyLoad.Failed) autopsies.load(symbol)
    }

    override fun onAutopsyDay(ticker: String, day: LocalDate) = autopsies.load(ticker.trim().uppercase(), day)

    override suspend fun onSavePurchase(ticker: String, draft: PurchaseDraft, replaces: LocalDate?): String? =
        autopsies.save(ticker.trim().uppercase(), draft, replaces)

    override suspend fun onDeletePurchase(ticker: String, day: LocalDate): String? =
        autopsies.remove(ticker.trim().uppercase(), day)

    override fun onEnsureCompareNames(tickers: List<String>) {
        val picks = ComparePick.list(tickers).map { it.key }
        val held = state.compareNames
        val failed = held != null && !held.isLoading && (held.error != null || held.errors.isNotEmpty())
        if (held == null || held.tickers != picks || failed) loadCompareNames(picks)
    }

    override fun onOpenCompareReports(reportIdA: String, reportIdB: String) {
        navigator.closeModals()
        navigator.push(Destination.CompareReports(reportIdA, reportIdB))
        loadCompare(reportIdA, reportIdB)
    }

    override fun onEnsureCompareReports(reportIdA: String, reportIdB: String) {
        val held = state.compareReports
        if (held == null || held.reportIdA != reportIdA || held.reportIdB != reportIdB ||
            (held.error != null && !held.isLoading)
        ) {
            loadCompare(reportIdA, reportIdB)
        }
    }

    override fun onOpenInbox(category: String?) {
        navigator.requestInboxCategory(category)
        onSelectTab(ShellTab.Inbox)
        navigator.popToRoot(ShellTab.Inbox, ::onEntryPopped)
    }

    override fun onOpenInboxFor(ticker: String) {
        navigator.requestInboxTicker(ticker)
        onOpenInbox(null)
    }

    override fun onOpenNamesToAdd() {
        navigator.requestNamesFocusAdd()
        onSelectTab(ShellTab.Names)
        navigator.popToRoot(ShellTab.Names, ::onEntryPopped)
    }

    override fun onOpenHoldingsImport() {
        navigator.closeModals()
        navigator.requestNamesImport()
        onSelectTab(ShellTab.Names)
        navigator.popToRoot(ShellTab.Names, ::onEntryPopped)
    }

    override fun onOpenPulseAt(chapter: String) {
        navigator.closeModals()
        navigator.push(Destination.Pulse(null, chapter))
    }

    override fun onSearchTickers(query: String) = suggestTickers(query)
    override fun onLoadAllNotes() = allNotes()
    override fun onLoadNotesTrail(ticker: String) = notesTrail(ticker)
    override suspend fun onSaveNoteFor(reportId: String, text: String): Boolean = saveNoteFor(reportId, text)
    override fun onSaveNoteOnLeave(reportId: String, text: String) {
        // The page also closes when the data was deleted: nothing may come back then.
        if (state.tokens == null) return
        noteKeeper.keep(reportId, text, noteTicker(reportId))
        viewModelScope.launch { saveNoteFor(reportId, text) }
    }
    override fun onRefreshHistory() = refreshReportHistory()
    override fun onSearch(query: String) = search(query)

    override fun onAddRecentSearch(query: String) {
        val q = query.trim().ifBlank { return }
        val updated = (listOf(q) + state.recentSearches.filterNot { it.equals(q, ignoreCase = true) }).take(RECENT_SEARCHES_MAX)
        sessionStore.saveRecentSearches(updated)
        publish(state.copy(recentSearches = updated))
    }

    override fun onClearRecentSearches() {
        sessionStore.saveRecentSearches(emptyList())
        publish(state.copy(recentSearches = emptyList()))
    }

    override fun onDisableAlertType(type: String) = setNotificationPreference(type, enabled = false, announce = false)

    /**
     * Saves [text] as the note of [reportId] (any report, or a company by its `companyNoteKey`). True once the server has
     * it; until then it stays on this phone and is sent by itself ([noteKeeper]), which the person is told once.
     */
    suspend fun saveNoteFor(reportId: String, text: String): Boolean {
        if (state.tokens == null) return false
        val error = noteKeeper.save(reportId, text, noteTicker(reportId)) ?: return true
        if (!toldNoteWaits) {
            toldNoteWaits = true
            val message = when {
                error is NoteTooLong -> OfflineCopy.NOTE_TOO_LONG
                isPassing(error) -> OfflineCopy.NOTE_KEPT
                else -> toMessage(error)
            }
            publish(state.copy(message = message))
        }
        return false
    }

    private fun noteTicker(key: String): String? = companyNoteTicker(key)
        ?: (state.reportHistory.firstOrNull { it.reportId == key }?.ticker
            ?: state.deepDiveReport?.takeIf { it.reportId == key }?.ticker
            ?: state.nameDetail?.ticker)?.trim()?.uppercase()?.ifBlank { null }

    /** The note on the server now; null when there is none. */
    private suspend fun readServerNote(key: String): ServerNote? {
        var note: ServerNote? = null
        runAuthorizedWithRefresh {
            val token = requireTokens().accessToken
            val company = companyNoteTicker(key)
            note = if (company != null) {
                client.getCompanyNote(state.apiBaseUrl, token, company).let { ServerNote(it.text, it.updatedAt) }
            } else {
                client.getReportNote(state.apiBaseUrl, token, key)?.let { ServerNote(it.content, it.updatedAt) }
            }
        }?.let { throw it }
        return note
    }

    /** The server has a note: the notes cache, the trail and [UiState.allNotes] follow. What is being typed is left alone. */
    private suspend fun onNoteSaved(key: String, ticker: String?, note: ServerNote) {
        toldNoteWaits = false
        showNote(key, ticker, note)
    }

    /** [note] is the server's: it goes to the cache, and on every page that shows it. */
    private suspend fun showNote(key: String, ticker: String?, note: ServerNote) {
        val company = companyNoteTicker(key)
        if (company != null) {
            val entry = NoteTrailEntry(key, company, note.text, note.updatedAt, filingPeriod = null, verdict = null)
            runCatchingNonCancellation { cacheStore.cacheCompanyNote(entry) }
            publishCachedNotes(company)
            return
        }
        val saved = ReportNoteView(note.text, note.updatedAt.orEmpty())
        val open = state.deepDiveReport?.takeIf { it.reportId == key }
        if (open != null) publish(state.copy(reportNote = saved))
        runCatchingNonCancellation { cacheStore.cacheReportNote(key, saved, report = open, ticker = ticker) }
        // A report with a note is kept for offline reading.
        runCatchingNonCancellation { cacheStore.setDeepDiveNotePinned(key, note.text.isNotBlank()) }
        publishCachedNotes(ticker)
    }

    /** After a note was saved: the trail of [ticker] and all notes, from the cache. */
    private suspend fun publishCachedNotes(ticker: String?) {
        if (ticker != null) runCatchingNonCancellation { cacheStore.getNotesTrail(ticker) }.onSuccess { savedTrails[ticker] = it }
        runCatchingNonCancellation { cacheStore.getAllNotes() }.onSuccess { savedNotes = it }
        publishNotes()
    }

    /** Shows the saved notes with what waits on this phone in their place, on every page that has them. */
    private fun publishNotes() {
        val unsent = noteKeeper.unsent.values
        val trails = savedTrails.mapValues { (ticker, trail) -> withUnsent(trail, unsent.filter { it.ticker == ticker }) }
        publish(
            state.copy(
                unsentNotes = unsent.associate { it.key to it.text },
                allNotes = withUnsent(savedNotes, unsent).filter { it.text.isNotBlank() },
                notesTrails = trails,
                nameDetail = state.nameDetail?.let { held -> held.copy(notesTrail = trails[held.ticker] ?: held.notesTrail) }
            )
        )
    }

    /** The user's company notes from the server into the cache (a new phone starts without any). */
    private suspend fun syncCompanyNotes() {
        runCatchingNonCancellation {
            val saves = noteKeeper.saves
            val notes = client.getCompanyNotes(state.apiBaseUrl, requireTokens().accessToken)
            // One was saved while the list was on its way: it may hold the words from before.
            if (saves == noteKeeper.saves) cacheStore.replaceCompanyNotes(notes)
        }
    }

    /**
     * The notes on the Deep Dives in [reports] this phone has not read yet: a new phone starts without any, and a note
     * that names another company must show there without its own page being opened first.
     */
    private suspend fun syncReportNotes(reports: List<ReportHistoryItem>) {
        var found = false
        for (item in reports) {
            val ticker = item.ticker?.trim()?.uppercase()?.ifBlank { null } ?: continue
            if (item.type != "deep_dive" || item.reportId in reportNotesAsked) continue
            if (cacheStore.getCachedReportNote(item.reportId) != null) continue
            // No sign-in handling here: clearing the session waits for this job, so it must not run inside it.
            val answer = runCatchingNonCancellation {
                client.getReportNote(state.apiBaseUrl, requireTokens().accessToken, item.reportId)
            }
            val failure = answer.exceptionOrNull()
            // A Deep Dive without a note is asked about once; after any other failure the next refresh asks again.
            if (failure == null || (failure as? ProductApiException)?.code == 404) reportNotesAsked += item.reportId
            val note = answer.getOrNull() ?: continue
            // Written and saved while the call ran: that one is newer.
            if (cacheStore.getCachedReportNote(item.reportId) != null) continue
            cacheStore.cacheReportNote(item.reportId, note, ticker = ticker)
            found = found || note.content.isNotBlank()
        }
        if (found) allNotes()
    }

    override fun onResumeLastViewed(report: LastViewedReport) {
        if (report.type == "PULSE") {
            navigator.push(Destination.Pulse(report.referenceDate?.ifBlank { null }))
            resumeLastViewed(report)
        } else {
            if (isReportOnTop(report.reportId)) return
            navigator.push(Destination.Report(report.reportId, reportTicker(report.reportId, null)))
            openHistoryReport(report.reportId)
        }
    }

    override fun onDismissResumeCard() = dismissResumeCard()

    override fun onRefreshPulse() = refreshPulse()
    override fun onSelectMacroRange(days: Int) = openMacroStressDashboard(days)
    override fun onRefreshMacro() = refreshMacroStress()

    override fun onRefreshNames() {
        tabFreshness.mark(ShellTab.Names, System.currentTimeMillis())
        // The snapshots refresh on their own, so the board's states and scores update even when the list call fails.
        refreshWatchlist(thenSnapshots = false)
        refreshMonitorSnapshots()
        refreshAlertLedger()
    }

    override fun onAddName(ticker: String) = addWatchlistTicker(ticker)
    override fun onAddNameFromBoard(ticker: String) = addWatchlistTicker(ticker, announce = false)
    override fun onAddFailureShown() {
        if (state.watchlistAddFailure != null) publish(state.copy(watchlistAddFailure = null))
    }
    override fun onRemoveName(ticker: String) = removeWatchlistTicker(ticker)
    override fun onUnfollowName(ticker: String) = removeWatchlistTicker(ticker, announce = true)
    override fun onSetFollowing(ticker: String, on: Boolean) = setFollowing(ticker, on)
    override suspend fun onImportHoldingsCsv(csv: String): Result<HoldingsImportResultView> = importHoldingsCsv(csv)
    override suspend fun onExportCompanies(): Result<String> = companyListCsv()

    override fun onRefreshInbox() = refreshAlertLedger()
    override fun onSubmitAlertFeedback(alertId: String, feedback: String) = submitAlertFeedback(alertId, feedback)
    override fun onMuteAlert(alertId: String) = muteAlert(alertId)

    override fun onMarkInboxSeen() {
        val now = System.currentTimeMillis()
        sessionStore.saveLastInboxVisitAtMs(now)
        publish(state.copy(lastInboxVisitAtMs = now))
    }

    override fun onTickerChange(ticker: String) = selectTicker(ticker)
    override fun onReportNoteChange(content: String) = updateReportNoteDraft(content)
    override fun onSaveReportNote() = saveReportNote()
    override fun onGenerateOppositeCase() = generateOppositeCase()
    override fun onRefreshConviction() = refreshConvictionTimeline()
    override fun onRefreshConvictionFor(ticker: String) = refreshConvictionTimeline(ticker)
    override fun onRunScenario(years: Int?, growth: Double?, wacc: Double?) = runScenario(years, growth, wacc)
    override fun onSubmitReportFeedback(code: String, message: String) = submitReportFeedback(code, message)
    override fun onNotify(message: String) = notifyUser(message)
    override fun onRefreshPageToken(onResult: (String?) -> Unit) = refreshAccessTokenForPage(onResult)
    override fun onRefreshWarRoom() = refreshWarRoom()
    override fun onAutoRefreshWarRoom() = refreshWarRoom(announce = false)
    override fun onRefreshScenarioTemplates() = refreshScenarioStressTemplates(force = true)
    override fun onSelectScenarioTemplate(scenarioId: String) = selectScenarioStressTemplate(scenarioId)
    override fun onRunScenarioStress(scenarioId: String?) = runScenarioStress(scenarioId)
    override fun onOpenScenarioRun(runId: String, scenarioId: String?) = openScenarioStressRun(runId, scenarioId)

    override fun onSetNotificationsEnabled(enabled: Boolean) = setNotificationsEnabled(enabled)
    override fun onSetBiometricLock(enabled: Boolean) = setBiometricLockEnabled(enabled)
    override fun onSetNotificationPreference(type: String, enabled: Boolean) = setNotificationPreference(type, enabled)
    override fun onSaveApiBaseUrl(url: String) = updateApiBaseUrl(url)
    override fun onRefreshConvictionInsights() = refreshConvictionInsights()

    override fun onSetAppearance(value: AppearancePrefs) {
        sessionStore.saveAppearance(value)
        publish(state.copy(appearance = value))
    }

    override fun onMessageShown() = clearMessage()

    override fun onMessageAction(action: MessageAction) {
        when (action) {
            is MessageAction.OpenReport -> onOpenReport(action.reportId, action.ticker)
            is MessageAction.UseEarlierCode -> identity.earlierCode?.let { code ->
                // The message stood a while: a company may have been added since, which would stay behind unseen.
                val warning = action.warningFor(state)
                if (warning != null) {
                    publish(state.copy(message = warning.message, messageAction = warning))
                } else {
                    onUseRecoveryCode(code) { error -> if (error != null) publish(state.copy(message = error)) }
                }
            }
            is MessageAction.StartDeepDive -> onStartDeepDive(DeepDiveKey.of(action.ticker, action.period))
        }
    }

    // =====================================================================================================
    // Client data layer for PR-3 (5.5): built from endpoints the app already calls, cached in Room.
    // =====================================================================================================

    /** Caches what Name, Compare and the notes trail read later (report summary and note). Never throws. */
    private suspend fun cacheReportExtras(report: DeepDiveReportView, note: ReportNoteView?) {
        runCatchingNonCancellation { cacheStore.cacheReportSummary(report) }
        // Research and History label rows from these summaries: the report just read relabels its row now (its
        // period from the fact pack, phone test D-09), not after the next history refresh.
        report.toSummaryOrNull()?.let { summary ->
            publish(state.copy(reportSummaries = state.reportSummaries + (report.reportId to summary)))
        }
        if (note != null) runCatchingNonCancellation { cacheStore.cacheReportNote(report.reportId, note, report) }
    }

    private suspend fun computeSnapshotDeltas(
        snapshots: List<ThesisMonitorSnapshotView>,
        sinceMs: Long,
        /** With no reading at or before [sinceMs]: the first reading this phone holds, if taken before this time. */
        oldestBeforeMs: Long? = null
    ): Map<String, SnapshotDelta> {
        if (sinceMs <= 0L) return emptyMap()
        val takenAt = System.currentTimeMillis()
        return snapshots.mapNotNull { snapshot ->
            val ticker = snapshot.ticker.trim().uppercase().ifBlank { return@mapNotNull null }
            val current = SnapshotPoint(ticker, takenAt, snapshot.state, snapshot.score, snapshot.freshnessScore, snapshot.reportId)
            val previous = runCatchingNonCancellation { cacheStore.getSnapshotAtOrBefore(ticker, sinceMs) }.getOrNull()
            val oldest = if (previous == null && oldestBeforeMs != null) {
                runCatchingNonCancellation { cacheStore.getOldestSnapshot(ticker) }.getOrNull()?.takeIf { it.takenAtMs < oldestBeforeMs }
            } else {
                null
            }
            ticker to (oldest?.let { SnapshotDelta(ticker, current, it) } ?: snapshotDeltaSince(current, listOfNotNull(previous), sinceMs))
        }.toMap()
    }

    /** The change of [ticker] since the last Names visit; null until the history has an older reading. */
    fun snapshotDelta(ticker: String): SnapshotDelta? = state.snapshotDeltas[ticker.trim().uppercase()]

    /** Last Names / Inbox visit (epoch ms, 0 = never). */
    val lastNamesVisitAt: Long get() = state.lastNamesVisitAtMs
    val lastInboxVisitAt: Long get() = state.lastInboxVisitAtMs

    /** Fills [UiState.nameDetail] for [ticker]: snapshot, delta, latest report summary, notes trail, alerts. */
    fun openName(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        loadCompany(symbol)
        checks.load(symbol)
        market.load(symbol)
        loadWhatChanged(symbol)
        publish(state.copy(nameDetail = nameDetailFor(symbol, null, state.notesTrails[symbol].orEmpty(), loading = true)))
        viewModelScope.launch {
            val reportId = nameReportId(symbol)
            var summary = reportId?.let { runCatchingNonCancellation { cacheStore.getReportSummary(it) }.getOrNull() }
            if (summary == null && reportId != null) {
                runAuthorizedWithRefresh {
                    val report = client.getDeepDiveReport(state.apiBaseUrl, requireTokens().accessToken, reportId)
                    cacheReportExtras(report, null)
                    summary = report.toSummaryOrNull()
                }
            }
            val trail = loadNotesTrail(symbol)
            if (state.nameDetail?.ticker == symbol) {
                publish(state.copy(nameDetail = nameDetailFor(symbol, summary, trail, loading = false)))
                // Opened before the snapshots or the history had arrived (a restored Name entry right after launch):
                // the report they name now is fetched, so the page never offers "Build report" for a name that
                // has one. Only when the first look found no report at all, so a failed fetch does not loop.
                if (reportId == null && summary == null && nameReportId(symbol) != null) openName(symbol)
            }
        }
    }

    /** The report Name reads for [symbol]: its monitor snapshot's report, else its newest Deep Dive in the history. */
    private fun nameReportId(symbol: String): String? =
        state.monitorSnapshots.firstOrNull { it.ticker.equals(symbol, ignoreCase = true) }?.reportId?.ifBlank { null }
            ?: state.reportHistory.newestDeepDive(symbol)?.reportId

    private fun nameDetailFor(
        symbol: String,
        summary: ReportSummaryView?,
        trail: List<NoteTrailEntry>,
        loading: Boolean
    ): NameDetailView = NameDetailView(
        ticker = symbol,
        snapshot = state.monitorSnapshots.firstOrNull { it.ticker.equals(symbol, ignoreCase = true) },
        delta = state.snapshotDeltas[symbol],
        summary = summary,
        notesTrail = trail,
        alerts = state.alertLedger.filter { alert ->
            alert.ticker.equals(symbol, ignoreCase = true) ||
                alert.relatedTickers.any { it.equals(symbol, ignoreCase = true) }
        },
        reports = state.reportHistory.filter { it.ticker.equals(symbol, ignoreCase = true) },
        isLoading = loading,
        company = companyFacts[symbol],
        companyLoad = companyLoads[symbol] ?: CompanyLoad.Idle,
        companyNoteUnread = symbol in companyNotesUnread,
        checks = checks.checks(symbol),
        checksLoad = checks.loadOf(symbol),
        prices = market.prices(symbol),
        insiders = market.insiders(symbol),
        beforeBuy = beforeBuy(symbol),
        whatChanged = whatChangedOf(symbol)
    )

    /** Only once the Deep Dives of this person are known: who has one is not asked to get it. */
    private fun beforeBuy(symbol: String): BeforeYouBuyView? = market.beforeBuy(symbol)?.takeIf { state.reportHistoryLoaded }

    /** Away once this person has the newer Deep Dive too, until the server has answered with that one. */
    private fun whatChangedOf(symbol: String): WhatChangedView? =
        whatChanged.of(symbol)?.takeIf { it.fits(deepDivesOf(state.reportHistory, symbol)) }

    private fun loadWhatChanged(symbol: String) =
        whatChanged.load(symbol, deepDivesOf(state.reportHistory, symbol).map { it.reportId }.toSet())

    /** Loads [symbol]'s key numbers and filings and puts them on its Name page. One load at a time per company. */
    private fun loadCompany(symbol: String) {
        if (companyLoads[symbol] == CompanyLoad.Loading) return
        companyLoads[symbol] = CompanyLoad.Loading
        viewModelScope.launch {
            var facts: CompanyFactsView? = null
            val error = runAuthorizedWithRefresh {
                facts = client.getCompany(state.apiBaseUrl, requireTokens().accessToken, symbol)
            }
            facts?.let {
                companyFacts[symbol] = it
                keepScore(symbol, it)
            }
            val unknown = error is ProductApiException && error.code == 404
            companyLoads[symbol] = if (error == null || unknown) CompanyLoad.Idle else CompanyLoad.Failed
            publishCompany(symbol)
        }
    }

    private fun publishCompany(symbol: String) {
        val held = state.nameDetail?.takeIf { it.ticker == symbol } ?: return
        publish(
            state.copy(
                nameDetail = held.copy(company = companyFacts[symbol], companyLoad = companyLoads[symbol] ?: CompanyLoad.Idle)
            )
        )
    }

    private fun publishChecks(symbol: String) {
        val held = state.nameDetail?.takeIf { it.ticker == symbol } ?: return
        publish(
            state.copy(
                nameDetail = held.copy(checks = checks.checks(symbol), checksLoad = checks.loadOf(symbol))
            )
        )
    }

    private fun publishMarket(symbol: String) {
        val held = state.nameDetail?.takeIf { it.ticker == symbol } ?: return
        publish(
            state.copy(
                nameDetail = held.copy(
                    prices = market.prices(symbol),
                    insiders = market.insiders(symbol),
                    beforeBuy = beforeBuy(symbol),
                    whatChanged = whatChangedOf(symbol)
                )
            )
        )
    }

    override fun onRetryChecks(ticker: String) {
        checks.load(ticker.trim().uppercase().ifBlank { return })
    }

    override suspend fun onSaveCheck(ticker: String, change: CheckChange): String? =
        checks.save(ticker.trim().uppercase(), change)?.let(::toMessage)

    override fun onRetryCompany(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        loadCompany(symbol)
        publishCompany(symbol)
        viewModelScope.launch {
            val trail = loadNotesTrail(symbol)
            val held = state.nameDetail?.takeIf { it.ticker == symbol } ?: return@launch
            publish(state.copy(nameDetail = nameDetailFor(symbol, held.summary, trail, held.isLoading)))
        }
    }

    /**
     * Rebuilds the held [UiState.nameDetail] after its inputs changed (snapshots, history, alerts): the page reads
     * the new snapshot, reports and alerts, and a page that found no report fetches the one the new data names.
     */
    private fun refreshHeldNameDetail() {
        val held = state.nameDetail ?: return
        val symbol = held.ticker
        // Only while a Name page for it is on a stack: a popped page needs no rebuild, and must not fetch again on
        // every refresh. When a Name page for it comes back, onEnsureName brings it up to date.
        if (!navigator.isOnAnyStack { it is Destination.Name && it.ticker.equals(symbol, ignoreCase = true) }) return
        if (!held.isLoading && held.summary == null && nameReportId(symbol) != null) {
            openName(symbol)
            return
        }
        loadWhatChanged(symbol)
        publish(state.copy(nameDetail = nameDetailFor(symbol, held.summary, held.notesTrail, held.isLoading)))
    }

    private fun DeepDiveReportView.toSummaryOrNull(): ReportSummaryView? =
        runCatching { toReportSummary() }.getOrNull()

    /**
     * Fills [UiState.notesTrails] for [ticker]: lists the ticker's reports (`listReports`), fetches notes that
     * are not cached yet, caches them, and publishes the trail newest first.
     */
    fun notesTrail(ticker: String) {
        val symbol = ticker.trim().uppercase().ifBlank { return }
        viewModelScope.launch { loadNotesTrail(symbol) }
    }

    private suspend fun loadNotesTrail(symbol: String): List<NoteTrailEntry> {
        runAuthorizedWithRefresh {
            val reports = client.listReports(state.apiBaseUrl, requireTokens().accessToken)
                .filter { it.type == "deep_dive" && it.ticker.equals(symbol, ignoreCase = true) }
            // Read again each time, side by side: another phone may have changed them.
            val saves = noteKeeper.saves
            val answers = reports.map { item ->
                viewModelScope.async {
                    item.reportId to runCatchingNonCancellation {
                        client.getReportNote(state.apiBaseUrl, requireTokens().accessToken, item.reportId)
                    }
                }
            }.awaitAll()
            if (saves != noteKeeper.saves) return@runAuthorizedWithRefresh
            for ((reportId, answer) in answers) {
                if (answer.isFailure) continue
                val note = answer.getOrNull()
                noteKeeper.saw(reportId, note?.let { ServerNote(it.content, it.updatedAt) }, fresh = true)
                // The ticker comes from the history row: the report itself may not be cached.
                if (note != null) cacheStore.cacheReportNote(reportId, note, ticker = symbol)
            }
        }
        val noteError = runAuthorizedWithRefresh {
            val saves = noteKeeper.saves
            val note = client.getCompanyNote(state.apiBaseUrl, requireTokens().accessToken, symbol)
            if (saves != noteKeeper.saves) return@runAuthorizedWithRefresh
            noteKeeper.saw(note.reportId, ServerNote(note.text, note.updatedAt), fresh = true)
            cacheStore.cacheCompanyNote(note)
        }
        val unread = noteError != null && companyNoteKey(symbol) !in noteKeeper.unsent &&
            runCatchingNonCancellation { cacheStore.getCachedReportNote(companyNoteKey(symbol)) }.getOrNull() == null
        if (unread) companyNotesUnread += symbol else companyNotesUnread -= symbol
        val trail = runCatchingNonCancellation { cacheStore.getNotesTrail(symbol) }.getOrDefault(emptyList())
        // What the person sees now is what their next words are written over.
        trail.forEach { noteKeeper.saw(it.reportId, ServerNote(it.text, it.updatedAt), fresh = false) }
        savedTrails[symbol] = trail
        publishNotes()
        return state.notesTrails[symbol].orEmpty()
    }

    /** Fills [UiState.allNotes] from the cache (every non-empty note, newest first). */
    fun allNotes() {
        viewModelScope.launch {
            savedNotes = runCatchingNonCancellation { cacheStore.getAllNotes() }.getOrDefault(emptyList())
            publishNotes()
        }
    }

    /** Loads two reports for Compare reports into [UiState.compareReports] (network, else the offline copy). */
    fun loadCompare(reportIdA: String, reportIdB: String) {
        publish(state.copy(compareReports = CompareReportsState(reportIdA, reportIdB)))
        viewModelScope.launch {
            val a = fetchReportForCompare(reportIdA)
            val b = fetchReportForCompare(reportIdB)
            val current = state.compareReports ?: return@launch
            if (current.reportIdA != reportIdA || current.reportIdB != reportIdB) return@launch
            publish(
                state.copy(
                    compareReports = current.copy(
                        a = a,
                        b = b,
                        isLoading = false,
                        error = if (a == null || b == null) AppMessages.REPORTS_NOT_LOADED else null
                    )
                )
            )
        }
    }

    private suspend fun fetchReportForCompare(reportId: String): DeepDiveReportView? {
        if (state.deepDiveReport?.reportId == reportId) return state.deepDiveReport
        var report: DeepDiveReportView? = null
        runAuthorizedWithRefresh {
            report = client.getDeepDiveReport(state.apiBaseUrl, requireTokens().accessToken, reportId).also {
                cacheReportExtras(it, null)
            }
        }
        return report ?: runCatchingNonCancellation { cacheStore.getCachedDeepDive(reportId) }.getOrNull()
    }

    /**
     * [symbol]'s yearly and quarterly figures from the SEC (through the server), kept for the session once read. The second value
     * says why they could not be read. Both are null for a company Thesis does not know: an answer, not a failure. An
     * answer whose quarters the SEC did not give is asked for again the next time.
     */
    private suspend fun readFigures(symbol: String): Pair<CompanyFactsView?, String?> {
        val held = companyFacts[symbol]?.takeIf { it.history.isNotEmpty() }
        if (held?.quartersUnread == false) return held to null
        var facts: CompanyFactsView? = null
        val error = runAuthorizedWithRefresh {
            facts = client.getCompany(state.apiBaseUrl, requireTokens().accessToken, symbol)
        }
        val read = facts
        if (read != null) companyFacts[symbol] = read
        return when {
            error is ProductApiException && error.code == 404 -> null to null
            // The years that were read before still stand.
            held != null && read?.history.isNullOrEmpty() -> held to null
            error != null -> null to toMessage(error)
            read != null && read.secUnavailable && read.history.isEmpty() -> null to AppMessages.LOAD_FAILED
            else -> read to null
        }
    }

    /** The DCF calculator's company: its yearly figures from the SEC, else those of its newest Deep Dive. */
    private fun loadDcf(symbol: String) {
        publish(state.copy(dcfCompany = DcfCompany(symbol, state.companyNames[symbol])))
        viewModelScope.launch {
            val (facts, error) = readFigures(symbol)
            if (state.dcfCompany?.ticker != symbol) return@launch
            val rows = facts?.history.orEmpty().ifEmpty {
                state.reportSummaries.values.filter { it.ticker.equals(symbol, ignoreCase = true) }
                    .maxWithOrNull(compareBy({ ReportPeriod.parse(it.filingPeriod)?.rank ?: 0 }, { it.generatedAt.orEmpty() }))
                    ?.annualHistory.orEmpty()
            }
            publish(
                state.copy(
                    dcfCompany = DcfCompany(
                        ticker = symbol,
                        name = facts?.companyName ?: state.companyNames[symbol],
                        rows = rows,
                        currency = facts?.historyCurrency ?: "USD",
                        isLoading = false,
                        error = error.takeIf { rows.isEmpty() }
                    )
                )
            )
        }
    }

    /**
     * Compare names: the figures each company gave the SEC, for every column (a [ComparePick] key each), and the Deep
     * Dive on exactly a column's period for what only a Deep Dive has. Without any figures from there (offline), the
     * yearly rows of each company's newest Deep Dive.
     */
    fun loadCompareNames(tickers: List<String>) {
        val picks = ComparePick.list(tickers)
        val keys = picks.map { it.key }
        val symbols = picks.map { it.ticker }.distinct()
        publish(state.copy(compareNames = CompareNamesState(keys)))
        viewModelScope.launch {
            val companies = LinkedHashMap<String, CompanyFactsView>()
            val errors = LinkedHashMap<String, String>()
            // Side by side: the server reads a company it has not seen before from the SEC, which takes a moment.
            symbols.map { symbol -> async { symbol to readFigures(symbol) } }
                .awaitAll()
                .forEach { (symbol, read) ->
                    val (facts, error) = read
                    if (facts != null) companies[symbol] = facts
                    if (error != null) errors[symbol] = error
                }
            val newest = symbols.associateWith { newestReportId(it) }
            val summaries = LinkedHashMap<String, ReportSummaryView?>()
            if (companies.isEmpty() && picks.none { it.quarterly }) {
                for (symbol in symbols) {
                    summaries[symbol] = newest[symbol]?.let { summaryForCompare(it) }
                    if (summaries[symbol]?.annualHistory?.isNotEmpty() == true) errors.remove(symbol)
                }
            }
            val dives = LinkedHashMap<String, ReportSummaryView>()
            for (pick in picks) {
                val period = pick.period ?: ComparePeriods.of(companies[pick.ticker]).of(pick.quarterly).firstOrNull() ?: continue
                val reportId = state.reportHistory.ownedPeriods(pick.ticker)[period] ?: continue
                summaryForCompare(reportId)?.let { dives[pick.key] = it }
            }
            if (state.compareNames?.tickers != keys) return@launch
            publish(
                state.copy(
                    compareNames = CompareNamesState(
                        tickers = keys,
                        summaries = summaries,
                        isLoading = false,
                        errors = errors,
                        companies = companies,
                        dives = dives,
                        withDeepDive = newest.filterValues { it != null }.keys
                    )
                )
            )
        }
    }

    /** The newest Deep Dive of [symbol]; the open report counts too, before the history lists it. */
    private fun newestReportId(symbol: String): String? {
        val open = state.deepDiveReport?.takeIf { it.ticker.equals(symbol, ignoreCase = true) }
        return compareNamesReportId(symbol, state.monitorSnapshots, state.reportHistory, open?.reportId)
    }

    private suspend fun summaryForCompare(reportId: String): ReportSummaryView? {
        val open = state.deepDiveReport?.takeIf { it.reportId == reportId }
        if (open != null) return open.toSummaryOrNull()
        return runCatchingNonCancellation { cacheStore.getReportSummary(reportId) }.getOrNull()
            ?: fetchReportForCompare(reportId)?.toSummaryOrNull()
    }

    override fun onEnsureComparePeriods(tickers: List<String>) {
        tickers.filter { state.comparePeriods[it]?.isComplete != true && comparePeriodsLoading.add(it) }.forEach { symbol ->
            publish(state.copy(comparePeriods = state.comparePeriods - symbol))
            viewModelScope.launch {
                try {
                    val (facts, error) = readFigures(symbol)
                    val periods = if (error != null) ComparePeriods(failed = true) else ComparePeriods.of(facts)
                    publish(state.copy(comparePeriods = state.comparePeriods + (symbol to periods)))
                } finally {
                    comparePeriodsLoading.remove(symbol)
                }
            }
        }
    }

    /**
     * Search (5.26): local hits (followed names, report history and cached company names, note text) at once,
     * then server ticker matches. A newer query cancels the older one.
     */
    fun search(query: String) {
        searchJob?.cancel()
        val q = query.trim()
        if (q.isEmpty()) {
            publish(state.copy(searchResults = null))
            return
        }
        searchJob = viewModelScope.launch {
            val notes = withUnsent(runCatchingNonCancellation { cacheStore.getAllNotes() }.getOrDefault(emptyList()), noteKeeper.unsent.values)
            val summaries = state.reportHistory.mapNotNull { item ->
                runCatchingNonCancellation { cacheStore.getReportSummary(item.reportId) }.getOrNull()?.let { item.reportId to it }
            }.toMap()
            val local = searchLocal(q, state.watchlist, state.reportHistory, summaries, notes)
                .copy(isSearchingServer = true)
            publish(state.copy(searchResults = local))
            var tickers = emptyList<TickerSearchItem>()
            val error = runAuthorizedWithRefresh {
                tickers = client.searchTickers(state.apiBaseUrl, requireTokens().accessToken, q)
            }
            // "No company has that name" is an answer; anything else is not, and says so.
            val failure = error?.takeUnless { it is ProductApiException && it.errorCode == "ticker_not_found" }?.let(::toMessage)
            if (state.searchResults?.query == local.query) {
                publish(state.copy(searchResults = local.copy(tickers = tickers, isSearchingServer = false, serverError = failure)))
            }
        }
    }

    companion object {
        private const val LOG_TAG = "ThesisRefresh"
        private const val PULSE_RETRY_DELAY_MS = 600L
        private const val TICKER_SUGGEST_DEBOUNCE_MS = 250L
        private const val MACRO_HISTORY_MIN_DAYS = 14
        private const val WEEK_MS = 7L * 24 * 60 * 60 * 1000
        private const val RECENT_SEARCHES_MAX = 8
        /** Reports whose missing summary [refetchMissingSummaries] reads again per history refresh. */
        private const val SUMMARY_REFETCH_LIMIT = 10
        private const val EARLIER_CODE_OFFERS = 3
        private const val EARLIER_CODE_WAIT_S = 30
        private const val PURCHASE_PREFS = "thesis_deep_dive_purchase"
        private const val KEY_PURCHASE_WAITING = "waiting"
        private const val DEEP_DIVE_RESUME_PREFS = "thesis_deep_dive_resume"
        private const val KEY_RESUME_JOB_ID = "job_id"
        private const val KEY_RESUME_TICKER = "ticker"
        private const val KEY_RESUME_PERIOD = "period"
        private const val KEY_RESUME_STARTED_AT = "started_at_ms"
        private const val DEEP_DIVE_POLL_INTERVAL_MS = 2_000L
        private const val DEEP_DIVE_READY_MESSAGE = AppMessages.DEEP_DIVE_READY
        private const val DEEP_DIVE_MAX_POLLS = 180 // 6 minutes at 2 s
        private const val DEEP_DIVE_MAX_WAIT_MS = 6 * 60 * 1000L
    }
}

private fun isBiometricSupported(application: Application): Boolean {
    val authenticators =
        BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
    val manager = BiometricManager.from(application.applicationContext)
    return manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
}

internal fun normalizeApiBaseUrl(input: String): String? {
    val trimmed = input.trim().trimEnd('/')
    if (trimmed.isBlank()) {
        return null
    }
    if ("""https?://""".toRegex(RegexOption.IGNORE_CASE).findAll(trimmed).count() != 1) {
        return null
    }
    if (trimmed.any(Char::isWhitespace)) {
        return null
    }

    val uri = runCatching { URI(trimmed) }.getOrNull() ?: return null
    val scheme = uri.scheme?.lowercase() ?: return null
    if (scheme != "http" && scheme != "https") {
        return null
    }

    val host = uri.host ?: return null
    if (uri.query != null || uri.fragment != null) {
        return null
    }

    val port = if (uri.port >= 0) ":${uri.port}" else ""
    val path = uri.rawPath?.trimEnd('/').orEmpty()

    return buildString {
        append(scheme)
        append("://")
        append(host)
        append(port)
        if (path.isNotBlank() && path != "/") {
            append(path)
        }
    }
}

/** [NavigatorStateStore] over the ViewModel's [SavedStateHandle] (plain strings, no parcelize). */
private class SavedStateNavigatorStore(private val handle: SavedStateHandle) : NavigatorStateStore {
    override fun get(key: String): String? = handle.get<String>(key)
    override fun set(key: String, value: String?) {
        if (value == null) handle.remove<String>(key) else handle[key] = value
    }
}

/**
 * [runCatching] that lets cancellation through. Inside a coroutine, plain runCatching also catches the
 * CancellationException of a cancelled job, so the job would carry on (publish, cache) instead of stopping.
 */
private inline fun <T> runCatchingNonCancellation(block: () -> T): Result<T> =
    try {
        Result.success(block())
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (error: Throwable) {
        Result.failure(error)
    }
