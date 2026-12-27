package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.preview.fixtures.AccountFixtures
import com.thesis.mobile.preview.fixtures.ChecksFixtures
import com.thesis.mobile.preview.fixtures.ResearchFixtures
import com.thesis.mobile.preview.fixtures.ShellFixtures
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import com.thesis.mobile.preview.fixtures.todayPage
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.navigation.ShellTab
import com.thesis.mobile.ui.screens.ChecksPanel
import com.thesis.mobile.ui.screens.ChecksSeed
import com.thesis.mobile.ui.screens.CompanyCards
import com.thesis.mobile.ui.screens.DeepDiveFixtures
import com.thesis.mobile.ui.screens.DeepDiveScreen
import com.thesis.mobile.ui.screens.DeleteAccountControl
import com.thesis.mobile.ui.screens.OnboardingScreen
import com.thesis.mobile.ui.screens.RecoveryCodeSection
import com.thesis.mobile.ui.screens.ScenarioStressScreen
import com.thesis.mobile.ui.screens.SetupScreen
import com.thesis.mobile.ui.screens.rememberChecksPanelState
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.shell.ShellActions
import com.thesis.mobile.ui.shell.ThesisShell
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.today.SeenSales
import com.thesis.mobile.ui.today.TodayGuess
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import org.junit.Test

/** The screens that the customer journeys of 27 December 2026 changed, at normal size and at 2.0 on 360 and 320 dp. Run: -Pscreens.only='^fix-' */
class StressFixesRenders {

    private fun sizes(name: String, heightDp: Int = PhoneSpec.HEIGHT_DP, largeHeightDp: Int = heightDp, settleMs: Long = 1_500, content: @Composable () -> Unit) {
        renderScreen("fix-$name", heightDp = heightDp, settleMs = settleMs, glow = false, content = content)
        for (width in listOf(PhoneSpec.NARROW_WIDTH_DP, 320)) {
            renderScreen("fix-$name-$width-2x", width, largeHeightDp, settleMs = settleMs, fontScale = 2f, glow = false, content = content)
        }
    }

    @Test fun welcome() = sizes("welcome") { OnboardingScreen(AccountFixtures.API, onComplete = {}) }
    @Test fun welcomeLink() = sizes("welcome-link") { OnboardingScreen(AccountFixtures.API, onComplete = {}, onUseCode = {}) }
    @Test fun setup() = sizes("setup") { SetupScreen(SetupState.Failed(AppMessages.NO_CONNECTION), onContinue = {}) }

    @Composable
    private fun Code(typing: Boolean) = Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) {
        RecoveryCodeSection(AccountFixtures.CODE, backedUp = true, onUse = { _, _ -> }, initiallyShown = !typing, initiallyTyping = typing)
    }
    @Test fun code() = sizes("code", largeHeightDp = 1_600) { Code(typing = false) }
    @Test fun codeTyping() = sizes("code-typing") { Code(typing = true) }

    @Test fun delete() = sizes("delete") {
        Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) { DeleteAccountControl(onDelete = {}, initiallyOpen = true) }
    }

    @Test fun check() = sizes("check", heightDp = 640) {
        ChecksPanel(
            rememberChecksPanelState(ChecksSeed(metric = CheckMetric.OperatingMargin, typed = "42.5", error = AppMessages.NO_CONNECTION)),
            ChecksFixtures.none, onSave = { null }, onSaved = {},
        )
    }

    /** Three companies, of which one could be tested, and is not hit. */
    @Test fun stress() = sizes("stress", heightDp = 2_000, largeHeightDp = 3_600) {
        val all = ResearchFixtures.stressRun
        val run = all.copy(
            run = all.run.copy(totalNames = 3, impactedNames = 0),
            impacts = all.impacts.takeLast(3).mapIndexed { i, it -> if (i == 0) it else it.copy(impactLevel = "unknown", stressScore = Double.NaN) },
            ruleSuggestions = emptyList(),
        )
        ResearchFixtures.Fixed {
            ScenarioStressScreen(
                templates = ResearchFixtures.templates, selectedScenarioId = "rates_higher_for_longer", run = run, templatesError = null,
                runError = null, isLoadingTemplates = false, isRunning = false, companies = listOf("V", "KO", "JPM"), onRefreshTemplates = {},
                onSelectTemplate = {}, onRunScenario = {}, onBack = {}, onOpenName = {}, onPickCompanies = {}, onCompare = {}, zone = ResearchFixtures.zone,
            )
        }
    }

    @Test fun pick() = sizes("pick", largeHeightDp = 1_600) {
        val apple = DeepDivePickRenders.APPLE
        ThesisShell(
            state = ShellFixtures.state.copy(
                deepDivePeriods = PeriodsState("AAPL", apple.choices!!.copy(newest = "2025-FY")),
                reportHistory = listOf(ReportHistoryItem("r1", "j1", "deep_dive", "AAPL", "2026-11-02T10:00:00Z", "2025-FY")),
                isDeepDiveRunning = true, deepDiveBuildTicker = "AAPL", deepDiveBuildPeriod = "2024-FY",
            ),
            navigator = ShellFixtures.navigator(ShellTab.Research, Destination.DeepDivePick("AAPL"), null), actions = object : ShellActions {},
        )
    }

    @Test fun calendar() = sizes("calendar", largeHeightDp = 1_600) { TodayCalendarPreview() }

    /** A year without an update: the economy and world dates ended weeks ago. */
    private val late = Clock.fixed(Instant.parse("2027-07-10T07:36:00Z"), TodayPageFixtures.zone)
    @Test fun datesEnded() = sizes("dates-ended", heightDp = 2_000, largeHeightDp = 3_000) { TodayPagePreview(clock = late) }
    @Test fun datesEndedStory() = sizes("dates-ended-story", settleMs = 1_700) { TodayStoryPreview(startAt = 4, clock = late) }
    /** They end while the land still shows them. */
    private val nearEnd = Clock.fixed(Instant.parse("2027-06-26T07:36:00Z"), TodayPageFixtures.zone)
    @Test fun datesEnding() = sizes("dates-ending", largeHeightDp = 1_400) { TodayPagePreview(clock = nearEnd) }

    /** A guess on the summer, while the card already has the autumn's sales. */
    @Test fun missedGuess() = sizes("missed-guess", heightDp = 1_600, largeHeightDp = 2_600) {
        val memory = TodayPageFixtures.resultsMemory.let {
            it.copy(
                guesses = listOf(TodayGuess("MSFT", LocalDate.of(2026, 9, 30), more = true, baseline = 16.0)),
                seenSales = it.seenSales + ("MSFT" to SeenSales(LocalDate.of(2026, 6, 30), LocalDate.of(2026, 7, 30))),
            )
        }
        val cards = todayPage(TodayPageFixtures.results, memory, TodayPageFixtures.resultsClock).cards()
        TodayPageLocals(TodayPageFixtures.resultsClock) {
            Box(Modifier.padding(horizontal = 12.dp, vertical = 24.dp)) { CompanyCards(cards, "MSFT", emptySet(), {}, {}, { _, _ -> }, {}, { _, _ -> }) }
        }
    }

    @Test fun restore() = sizes("restore") {
        DeepDiveScreen(
            report = null, isLoading = false, errorMessage = "Your Deep Dive isn’t ready.",
            reportNoteDraft = "", noteUpdatedAt = null, isSavingNote = false,
            convictionTimeline = DeepDiveFixtures.journal, convictionTimelineError = null, oppositeCase = null,
            oppositeCaseError = null, isGeneratingOppositeCase = false, onReportNoteChange = {},
            onSaveReportNote = {}, onGenerateOppositeCase = {}, onRefreshConvictionTimeline = {},
            scenarioResult = null, isRunningScenario = false, onRunScenario = { _, _, _ -> },
            onSubmitReportFeedback = { _, _ -> }, onNotify = {}, watchlist = listOf("AAPL"),
            onRetry = {}, onBack = {}, padding = PaddingValues(), onOpenScenarioStress = {}, webPage = null,
            onFollowChange = {}, onRestore = {},
        )
    }

    @Test fun rightToLeft() = sizes("rtl", heightDp = 200) {
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
            Column(Modifier.padding(ThesisSpace.gutter), Arrangement.spacedBy(12.dp)) {
                SegmentedControl(listOf("Year", "Quarter"), 0, {}, Modifier.fillMaxWidth())
                SegmentedControl(listOf("One", "Two", "Three"), 2, {}, Modifier.fillMaxWidth())
            }
        }
    }
}
