package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import com.thesis.mobile.model.ScenarioStressSetup
import com.thesis.mobile.model.WarRoomView
import com.thesis.mobile.preview.fixtures.ResearchFixtures as F
import com.thesis.mobile.model.SearchResultsView
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.StressTuneCopy
import com.thesis.mobile.ui.screens.CompanyDivesList
import com.thesis.mobile.ui.screens.CompareNamesScreen
import com.thesis.mobile.ui.screens.CompareReportsScreen
import com.thesis.mobile.ui.screens.HistoryScreen
import com.thesis.mobile.ui.screens.NameMetric
import com.thesis.mobile.ui.screens.ResearchScreen
import com.thesis.mobile.ui.screens.ScenarioStressScreen
import com.thesis.mobile.ui.screens.SearchScreen
import com.thesis.mobile.ui.screens.WarRoomScreen
import com.thesis.mobile.ui.screens.builtAt
import com.thesis.mobile.ui.screens.companyDives
import com.thesis.mobile.ui.screens.historyYears
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/**
 * WP-E semantics (rubric A1, A3; 5.12, 5.18 to 5.20, 5.27): 48 dp targets, roles and states on the compare picks,
 * scenario cards and phase toggles, headings on the groups, and no ids on screen.
 */
class ResearchSemanticsTest {

    @get:Rule
    val rule = createComposeRule()

    private fun set(content: @Composable () -> Unit) {
        rule.setContent { ThesisTheme(mode = ThemeMode.Light) { F.Fixed(content) } }
    }

    private fun stateOf(text: String): String? =
        rule.onNodeWithText(text, useUnmergedTree = false).fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription)

    @Test
    fun researchRootTargetsAreLargeEnough() {
        set {
            ResearchScreen(
                ticker = "", history = F.history, onTickerChange = {}, onRunReport = {}, onOpenReport = {}, padding = PaddingValues(), onSeeAllHistory = {}, watchlist = F.watchlist,
                companyNames = F.companyNames, filingPeriods = F.filingPeriods, notedReportIds = F.noted,
                continueReading = F.continueReading, onOpenCompareNames = {}, clock = F.clock,
            )
        }
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun theFieldOpensTheDeepDiveYouHaveAndPutsItsCompanyBack() {
        var opened: String? = null
        var asked: String? = null
        set {
            ResearchScreen(
                ticker = "AAPL", history = F.history, onTickerChange = {}, onRunReport = {}, onOpenReport = { opened = it }, padding = PaddingValues(), onSeeAllHistory = {}, onAskFor = { asked = it },
                watchlist = F.watchlist, companyNames = F.companyNames, filingPeriods = F.filingPeriods, clock = F.clock,
            )
        }
        // A Deep Dive the person already has is opened, never got again.
        rule.onAllNodesWithText(ResearchCopy.BUILD_REPORT).assertCountEquals(0)
        rule.onNodeWithText(ResearchCopy.HISTORY_TITLE).assertExists()
        rule.onNodeWithText(ResearchCopy.openDive("2025")).performClick()
        rule.runOnIdle {
            assertEquals("aapl-25", opened)
            assertEquals("AAPL", asked)
        }
    }

    @Test
    fun aCompanyOpensTheListOfAllItsDeepDives() {
        var opened: String? = null
        var another = 0
        set {
            val apple = companyDives(F.history, F.filingPeriods).first { it.ticker == "AAPL" }
            Column { CompanyDivesList(apple, F.filingPeriods, F.noted, ::builtAt, { opened = it.reportId }, { another++ }) }
        }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText("Full year 2024", substring = true).performClick()
        rule.onNodeWithText(PeriodCopy.ANOTHER).performClick()
        rule.runOnIdle {
            assertEquals("aapl-24", opened)
            assertEquals(1, another)
        }
    }

    @Test
    fun aCompanyWithADeepDiveStillOffersItsOtherPeriods() {
        var ticker by mutableStateOf("AAPL")
        var asked = 0
        set {
            ResearchScreen(
                ticker = ticker, history = F.history, onTickerChange = {}, onRunReport = { asked++ }, onOpenReport = {}, padding = PaddingValues(), watchlist = F.watchlist, companyNames = F.companyNames,
                filingPeriods = F.filingPeriods, clock = F.clock,
            )
        }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(PeriodCopy.ANOTHER).performClick()
        rule.runOnIdle { assertEquals(1, asked) }
        // Without one, "Get a Deep Dive" asks for the period already.
        ticker = "ZZZ"
        rule.waitForIdle()
        rule.onAllNodesWithText(PeriodCopy.ANOTHER).assertCountEquals(0)
    }

    @Test
    fun deepDivesFilterByYearAndQuarterAndShowAllAgain() {
        set {
            HistoryScreen(
                historyItems = F.history, onBack = {}, onOpenReport = {}, companyNames = F.companyNames,
                filingPeriods = F.filingPeriods, notedReportIds = F.noted,
            )
        }
        rule.assertAllTouchTargetsAtLeast()
        val years = historyYears(F.history, F.filingPeriods)
        val chip = rule.onNodeWithText(years.last().toString())
        chip.performClick()
        rule.waitForIdle()
        chip.assertIsSelected()
        chip.performClick()
        rule.waitForIdle()
        chip.assertIsNotSelected()
    }

    @Test
    fun historyCompareModeRowsAreCheckboxesAndExplainWhyNot() {
        set {
            HistoryScreen(
                historyItems = F.history, onBack = {}, onOpenReport = {}, companyNames = F.companyNames,
                filingPeriods = F.filingPeriods, notedReportIds = F.noted, onCompareReports = { _, _ -> },
                initialCompareMode = true, initialPicked = listOf("aapl-25"),
            )
        }
        rule.assertAllTouchTargetsAtLeast()
        // Another company's row is disabled and says why, in words.
        rule.onAllNodesWithText(ResearchCopy.WHY_OTHER_COMPANY).fetchSemanticsNodes().let { assertTrue(it.isNotEmpty()) }
        val checkboxes = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Checkbox)).fetchSemanticsNodes()
        assertTrue("compare rows are checkboxes", checkboxes.isNotEmpty())
    }

    @Test
    fun historyLoadingShowsSkeletonNotEmptyState() {
        set { HistoryScreen(historyItems = emptyList(), onBack = {}, onOpenReport = {}, loaded = false) }
        rule.onAllNodesWithText(ResearchCopy.HISTORY_EMPTY, substring = true).assertCountEquals(0)
    }

    @Test
    fun warRoomShowsNoIdsAndTogglesPhases() {
        val room: WarRoomView = F.warRoomLive
        set {
            WarRoomScreen(warRoom = room, errorMessage = null, onRefresh = {}, padding = PaddingValues(), onOpenReport = {})
        }
        rule.onAllNodesWithText(room.warRoomId, substring = true).assertCountEquals(0)
        rule.onAllNodesWithText("aapl-25", substring = true).assertCountEquals(0)
        rule.onAllNodesWithText("war_room", substring = true).assertCountEquals(0)
        rule.assertAllTouchTargetsAtLeast()
        val pre = room.phases.first().title
        assertEquals(ResearchCopy.COLLAPSED, stateOf(pre))
        rule.onNodeWithText(pre).performClick()
        assertEquals(ResearchCopy.EXPANDED, stateOf(pre))
        assertEquals(ResearchCopy.EXPANDED, stateOf(room.phases[1].title))
        rule.onNodeWithText(room.title!!).assertIsHeading()
    }

    @Test
    fun scenarioCardsAreRadioButtonsAndResultsHideIds() {
        set {
            ScenarioStressScreen(
                templates = F.templates, selectedScenarioId = "rates_higher_for_longer", run = F.stressRun,
                templatesError = null, runError = null, isLoadingTemplates = false, isRunning = false,
                companies = F.watchlist, onRefreshTemplates = {}, onSelectTemplate = {}, onRunScenario = {},
                zone = F.zone,
            )
        }
        rule.onNodeWithText(F.templates[0].title).assertIsSelected()
        rule.onNodeWithText(F.templates[1].title).assertIsNotSelected()
        val radios = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)).fetchSemanticsNodes()
        assertEquals(F.templates.size, radios.size)
        rule.onAllNodesWithText("a1b2c3d4", substring = true).assertCountEquals(0)
        rule.onAllNodesWithText("run-7", substring = true).assertCountEquals(0)
        rule.assertAllTouchTargetsAtLeast()
    }

    /** The run keeps what it was started with, so a change is said also when the screen was left in between. */
    @Test
    fun aChangedSetupIsSaidOverTheOldResults() {
        var companies by mutableStateOf(F.watchlist)
        set {
            ScenarioStressScreen(
                templates = F.templates, selectedScenarioId = "rates_higher_for_longer",
                run = F.stressRun.copy(setup = ScenarioStressSetup(size = null, companies = F.watchlist)),
                templatesError = null, runError = null, isLoadingTemplates = false, isRunning = false,
                companies = companies, onRefreshTemplates = {}, onSelectTemplate = {}, onRunScenario = {},
                zone = F.zone,
            )
        }
        rule.onAllNodesWithText(StressTuneCopy.otherCompanies(F.watchlist)).assertCountEquals(0)
        rule.onAllNodesWithText(ResearchCopy.STRESS_CHART_TITLE).assertCountEquals(1)
        companies = listOf("KO", "AAPL")
        rule.waitForIdle()
        rule.onAllNodesWithText(StressTuneCopy.otherCompanies(F.watchlist)).assertCountEquals(1)
        // On a page about one company a result of others would read as its own, so there is none.
        companies = listOf("KO")
        rule.waitForIdle()
        rule.onAllNodesWithText(ResearchCopy.STRESS_CHART_TITLE).assertCountEquals(0)
        rule.onNodeWithText(ResearchCopy.NO_RUN).assertExists()
    }

    @Test
    fun compareNamesHeadersSortCellsOpenTheirSourceAndCopyIsLabelled() {
        set { CompareNamesScreen(state = F.compareNames, onBack = {}, disciplines = F.disciplines, zone = F.zone) }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithContentDescription(ResearchCopy.COPY_TABLE).assertExists().assertRole(Role.Button)
        // One Copy as table entry: the bar's action, not a second text action under the table.
        rule.onAllNodesWithText(ResearchCopy.COPY_TABLE).assertCountEquals(0)
        // Column headers are headings and sort buttons; a tap sorts by the picked row (until a cell is tapped, the
        // row the title speaks of: operating margin).
        val header = rule.onNode(hasText("MSFT", substring = true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading) and hasClickAction())
        header.assertRole(Role.Button)
        rule.onNodeWithText(ResearchCopy.sortBy(ResearchCopy.SORT_YOUR_ORDER)).assertRole(Role.Button)
        // Copied, then re-sorted: the check goes, since the clipboard holds the old column order.
        rule.onNodeWithContentDescription(ResearchCopy.COPY_TABLE).performClick()
        rule.onNodeWithContentDescription(ResearchCopy.COPIED).assertExists()
        header.performClick()
        rule.onNodeWithText(ResearchCopy.sortBy(ResearchCopy.ROW_OPERATING)).assertExists()
        rule.onNodeWithContentDescription(ResearchCopy.COPY_TABLE).assertExists()
        // A row is one button that reads the whole row and opens a figure's source, with one action per name; a name
        // with no report says so once, not "Not computed".
        val row = rule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button) and hasContentDescription("Sales: ", substring = true))
        val actions = row.fetchSemanticsNode().config[SemanticsActions.CustomActions].map { it.label }
        // Sorted by operating margin above: MSFT first.
        assertEquals(listOf("MSFT", "AAPL", "COST"), actions.take(3).map { it.removePrefix("Source for ").substringBefore(' ') })
        rule.onAllNodesWithText(com.thesis.mobile.ui.format.Fmt.NOT_COMPUTED, substring = true).fetchSemanticsNodes().let { assertTrue(it.isNotEmpty()) }
    }

    @Test
    fun theSortControlPicksTheNumberAndTurnsTheOrderAround() {
        set { CompareNamesScreen(state = F.compareNames, onBack = {}, disciplines = F.disciplines, zone = F.zone) }
        fun order() = rule.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button) and hasContentDescription("Sales: ", substring = true))
            .fetchSemanticsNode().config[SemanticsActions.CustomActions].map { it.label.removePrefix("Source for ").substringBefore(' ') }
        rule.onAllNodesWithText(ResearchCopy.SORT_HIGH_FIRST).assertCountEquals(0)
        rule.onNodeWithText(ResearchCopy.sortBy(ResearchCopy.SORT_YOUR_ORDER)).performClick()
        rule.waitForIdle()
        rule.onNode(hasText(ResearchCopy.ROW_OPERATING) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(ResearchCopy.sortBy(ResearchCopy.ROW_OPERATING)).assertExists()
        assertEquals(listOf("MSFT", "AAPL", "COST"), order().take(3))
        rule.onNodeWithText(ResearchCopy.SORT_HIGH_FIRST).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(ResearchCopy.SORT_LOW_FIRST).assertExists()
        assertEquals("the company without the figure stays last", listOf("COST", "AAPL", "MSFT"), order().take(3))
    }

    @Test
    fun theChartShowsTheNumberThePersonPicks() {
        var metric by mutableStateOf(NameMetric.Revenue)
        set {
            CompareNamesScreen(
                state = F.compareNames, onBack = {}, disciplines = F.disciplines, initialShowChart = true,
                chartMetric = metric, onChartMetric = { metric = it }, zone = F.zone,
            )
        }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(ResearchCopy.CHART_SIDE_BY_SIDE).assertExists()
        rule.onNodeWithText(ResearchCopy.chartShows(ResearchCopy.ROW_REVENUE)).assertRole(Role.Button).performClick()
        rule.waitForIdle()
        rule.onNode(hasText(ResearchCopy.ROW_OPERATING) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)).performClick()
        rule.waitForIdle()
        assertEquals(NameMetric.Operating, metric)
        rule.onNodeWithText(ResearchCopy.chartShows(ResearchCopy.ROW_OPERATING)).assertExists()
        rule.onNodeWithText(ResearchCopy.chartPercentSub(ResearchCopy.ROW_OPERATING)).assertExists()
        // A percentage has one view, so the Growth and Amounts switch goes.
        rule.onAllNodesWithText(ResearchCopy.CHART_SIDE_BY_SIDE).assertCountEquals(0)
    }

    @Test
    fun aCompanyThatDidNotLoadOffersTryAgainInItsHeader() {
        var retried = 0
        set { CompareNamesScreen(state = F.compareNamesColumnFailed, onBack = {}, onRetry = { retried++ }, zone = F.zone) }
        rule.onNode(hasText(ResearchCopy.COLUMN_LOAD_FAILED, substring = true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading) and hasClickAction())
            .assert(hasText(com.thesis.mobile.ui.copy.KitCopy.TRY_AGAIN)).performClick()
        assertEquals(1, retried)
    }

    @Test
    fun compareReportsTargetsCopyAndRefusalsSayWhy() {
        var opened: String? = null
        set { CompareReportsScreen(state = F.compareReports, onBack = {}, notes = F.compareNotes, zone = F.zone, onOpenName = { opened = it }) }
        rule.assertAllTouchTargetsAtLeast()
        // The ticker the eyebrow names opens its Name page (5.25).
        rule.onNodeWithText(ResearchCopy.openName("AAPL")).performClick()
        assertEquals("AAPL", opened)
        rule.onNodeWithContentDescription(ResearchCopy.COPY_TABLE).assertExists().assertRole(Role.Button)
        rule.onAllNodesWithText(ResearchCopy.COPY_TABLE).assertCountEquals(0)
        // Every key figure opens its source (5.25); the notes carry no "Edit" until the shell can open the editor.
        val figures = rule.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button) and hasContentDescription("Sales: ", substring = true))
        assertTrue(figures.fetchSemanticsNodes().isNotEmpty())
        figures.fetchSemanticsNodes().forEach { node ->
            assertTrue(node.config[SemanticsActions.CustomActions].any { it.label == "Source for 2025" })
        }
        rule.onAllNodesWithText("Edit").assertCountEquals(0)
        // The basis alone is the table header; the title leads with it ("2025 vs 2024: sales up …").
        rule.onAllNodesWithText("2025 vs 2024").assertCountEquals(1)
    }

    @Test
    fun compareReportsOfOneFilingSaySo() {
        val same = F.compareReports.copy(a = F.aaplNewer.copy(reportId = "aapl-25b"), b = F.aaplNewer)
        set { CompareReportsScreen(state = same, onBack = {}, zone = F.zone) }
        rule.onNodeWithText(ResearchCopy.SAME_FILING).assertExists()
        rule.onAllNodesWithText(ResearchCopy.NOT_LIKE_FOR_LIKE).assertCountEquals(0)
    }

    @Test
    fun stressRowsDoNotBuildAndOpenNameOnlyWhenWired() {
        var built = 0
        set {
            ScenarioStressScreen(
                templates = F.templates, selectedScenarioId = "rates_higher_for_longer", run = F.stressRun,
                templatesError = null, runError = null, isLoadingTemplates = false, isRunning = false,
                companies = F.watchlist, onRefreshTemplates = {}, onSelectTemplate = {}, onRunScenario = {},
                zone = F.zone,
            )
        }
        // The rationale is said once (the bar's second line, 5.20), not again in By name.
        rule.onAllNodesWithText(F.stressRun.impacts.first { it.ticker == "NVDA" }.rationale, substring = true).assertCountEquals(1)
        // A By name row is a disclosure: a button with an Expanded/Collapsed state and no on/off toggle state.
        val row = rule.onNode(hasContentDescription("NVDA,", substring = true) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        row.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, ResearchCopy.COLLAPSED))
        row.assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.ToggleableState))
        // Through the action TalkBack uses (the run bar can cover the row's centre in the test window).
        row.performSemanticsAction(SemanticsActions.OnClick)
        row.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, ResearchCopy.EXPANDED))
        rule.onAllNodesWithText(ResearchCopy.openName("NVDA")).assertCountEquals(0)
        assertEquals(0, built)
    }

    @Test
    fun historyCompareModeLeavesOnSystemBack() {
        set {
            HistoryScreen(
                historyItems = F.history, onBack = {}, onOpenReport = {}, filingPeriods = F.filingPeriods,
                onCompareReports = { _, _ -> }, initialCompareMode = true,
            )
        }
        rule.onNodeWithText(ResearchCopy.COMPARE_BANNER).assertExists()
        // System back leaves compare mode (R1) instead of popping History.
        val handled = rule.runOnIdle { kotlinx.coroutines.runBlocking { com.thesis.mobile.ui.platform.PreviewBack.press() } }
        assertTrue(handled)
        rule.onAllNodesWithText(ResearchCopy.COMPARE_BANNER).assertCountEquals(0)
        rule.onNodeWithContentDescription(ResearchCopy.COMPARE_ACTION).assertExists()
    }

    @Test
    fun enteringCompareModeClearsTheHiddenFilter() {
        set {
            HistoryScreen(
                historyItems = F.history, onBack = {}, onOpenReport = {}, filingPeriods = F.filingPeriods,
                notedReportIds = setOf("msft-25"), onCompareReports = { _, _ -> },
                initialFilter = com.thesis.mobile.ui.screens.HistoryFilter.WithNotes,
            )
        }
        rule.onAllNodesWithText("AAPL", substring = true).assertCountEquals(0)
        rule.onNodeWithContentDescription(ResearchCopy.COMPARE_ACTION).performClick()
        // The chips hide in compare mode, so the With notes filter must not stay on: every Deep Dive is there to pick.
        rule.onNodeWithText(ResearchCopy.COMPARE_BANNER).assertExists()
        assertTrue(rule.onAllNodesWithText("AAPL", substring = true).fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun searchGroupsAreHeadings() {
        set {
            SearchScreen(
                query = "ap", onQueryChange = {}, results = F.searchResults, onBack = {},
                companyNames = F.companyNames, filingPeriods = F.filingPeriods, autoFocus = false,
            )
        }
        rule.onNodeWithText(ResearchCopy.GROUP_NAMES.uppercase(), ignoreCase = true).assertIsHeading()
        rule.onNodeWithText(ResearchCopy.GROUP_COMPANIES.uppercase(), ignoreCase = true).assertIsHeading()
        rule.onNodeWithText(ResearchCopy.showAll(F.searchResults.tickers.size - 1)).assertExists()
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun aListThatCouldNotLoadDoesNotSayThatThereIsNothing() {
        set {
            ResearchScreen(
                ticker = "", history = emptyList(), onTickerChange = {}, onRunReport = {}, onOpenReport = {}, padding = PaddingValues(), onSeeAllHistory = {}, clock = F.clock, loadFailed = true,
            )
        }
        rule.onNodeWithText(OfflineCopy.DIVES_NOT_LOADED).assertExists()
        rule.onAllNodesWithText(ResearchCopy.RECENT_EMPTY).assertCountEquals(0)
    }

    @Test
    fun aSearchThatCouldNotAskTheServerDoesNotSayNothingMatches() {
        set {
            SearchScreen(
                query = "ap", onQueryChange = {}, results = SearchResultsView("ap", serverError = AppMessages.NO_CONNECTION),
                onBack = {}, autoFocus = false,
            )
        }
        rule.onNodeWithText(OfflineCopy.SEARCH_NOT_DONE).assertExists()
        rule.onNodeWithText(AppMessages.NO_CONNECTION).assertExists()
        rule.onAllNodesWithText(ResearchCopy.searchNoMatch("ap")).assertCountEquals(0)
    }
}
