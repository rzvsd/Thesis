package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.platform.HapticKind
import com.thesis.mobile.ui.platform.PreviewBack
import com.thesis.mobile.ui.platform.PreviewHaptics
import com.thesis.mobile.ui.screens.BoardSeed
import com.thesis.mobile.ui.screens.BoardSort
import com.thesis.mobile.ui.screens.LocalBoardSeed
import com.thesis.mobile.ui.screens.LocalNameSeed
import com.thesis.mobile.ui.screens.NamePager
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.screens.NameSeed
import com.thesis.mobile.ui.screens.NamesScreen
import com.thesis.mobile.ui.screens.SHEET_MORE
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test

/** Names and Name semantics and callbacks (5.10, 5.11; section 6.3 WP-B acceptance). */
class NamesSemanticsTest {

    @get:Rule val rule = createComposeRule()

    @Before fun clearHaptics() = PreviewHaptics.clear()

    private val removed = mutableListOf<String>()
    private val opened = mutableListOf<String>()
    private val compared = mutableListOf<String>()
    private var builds = 0
    private var companyRetries = 0

    private fun board(
        seed: BoardSeed = BoardSeed(),
        undo: (suspend (String, String) -> Boolean)? = null,
        watchlist: List<String> = NamesFixtures.watchlist,
        onOpenCompare: (() -> Unit)? = {},
        onRunDeepDive: (String) -> Unit = {},
        liveWarRooms: Set<String> = emptySet(),
        onExport: (suspend () -> Result<String>)? = null,
        messages: MutableList<String> = mutableListOf(),
    ) {
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                NamesFixtures.Clocked {
                    CompositionLocalProvider(LocalBoardSeed provides seed) {
                        NamesScreen(
                            padding = PaddingValues(),
                            watchlist = watchlist,
                            monitorSnapshots = NamesFixtures.snapshots,
                            alerts = if (liveWarRooms.isEmpty()) NamesFixtures.alerts else NamesFixtures.alertsLive,
                            onRefresh = {}, onAddTicker = {}, onRemoveTicker = { removed += it }, onRunDeepDive = onRunDeepDive, onOpenResearch = {},
                            onImportHoldingsCsv = { Result.success(NamesFixtures.importResult) },
                            warRoomByTicker = NamesFixtures.warRooms,
                            onOpenWarRoom = { opened += it },
                            liveWarRooms = liveWarRooms,
                            snapshotDeltas = NamesFixtures.deltas,
                            lastVisitAtMs = NamesFixtures.lastVisitAtMs,
                            allNotes = NamesFixtures.notes,
                            companyNames = NamesFixtures.companyNames,
                            now = NamesFixtures.now,
                            onOpenName = { ticker, _, _ -> opened += ticker },
                            onCompare = {},
                            onOpenCompare = onOpenCompare,
                            onCompareWith = { compared += it },
                            companyScores = NamesFixtures.scores,
                            onExportCompanies = onExport,
                            onShowMessage = { messages += it },
                            onShowUndo = undo,
                        )
                    }
                }
            }
        }
    }

    private fun name(
        detail: NameDetailView?,
        seed: NameSeed = NameSeed(),
        onFollow: (Boolean) -> Unit = {},
        focusNote: Boolean = false,
        onPrevious: () -> Unit = {},
        onNext: () -> Unit = {},
    ) {
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                NamesFixtures.Clocked {
                    CompositionLocalProvider(LocalNameSeed provides seed) {
                        NameScreen(
                            padding = PaddingValues(),
                            ticker = detail?.ticker ?: "AAPL",
                            detail = detail,
                            following = true,
                            lastVisitAtMs = NamesFixtures.lastVisitAtMs,
                            pager = NamePager(2, 8),
                            now = NamesFixtures.now,
                            focusNote = focusNote,
                            onFollowChange = onFollow,
                            onOpenReport = { opened += it },
                            onBuildReport = { builds++ },
                            onRetryCompany = { companyRetries++ },
                            onPrevious = onPrevious,
                            onNext = onNext,
                        )
                    }
                }
            }
        }
    }

    @Test
    fun boardTitleIsHeadingAndTargetsAreLargeEnough() {
        board()
        rule.onNodeWithText(NamesCopy.TITLE).assertIsHeading()
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun aLiveWarRoomShowsTheLiveDotAndTheSheetOffersIt() {
        board(seed = BoardSeed(contextFor = "GOOGL"), liveWarRooms = NamesFixtures.liveWarRooms)
        // GOOGL is the list's sixth row; the list only composes the rows in view.
        rule.onNode(hasScrollToIndexAction()).performScrollToNode(hasText("GOOGL", substring = true))
        // The row's leading column holds the LiveDot (#11, #29): exactly one, on GOOGL.
        assertEquals(1, rule.onAllNodesWithContentDescription("Live", useUnmergedTree = true).fetchSemanticsNodes().size)
        rule.onNodeWithText(NamesCopy.WAR_ROOM).assertExists().performClick()
        assertEquals(listOf("wr-googl"), opened)
    }

    @Test
    fun aWarRoomOutsideItsLivePhaseShowsNoDotAndNoSheetAction() {
        board(seed = BoardSeed(contextFor = "GOOGL"))
        assertEquals(0, rule.onAllNodesWithContentDescription("Live", useUnmergedTree = true).fetchSemanticsNodes().size)
        rule.onNodeWithText(NamesCopy.WAR_ROOM).assertDoesNotExist()
    }

    @Test
    fun filterChipsReportSelection() {
        board()
        rule.onNodeWithText(NamesCopy.FILTER_ALL, substring = true).assertIsSelected()
        rule.onNodeWithText(NamesCopy.FILTER_CHANGED, substring = true).assertIsNotSelected().performClick()
        rule.onNodeWithText(NamesCopy.FILTER_CHANGED, substring = true).assertIsSelected()
    }

    @Test
    fun filterAndSortSurviveASwitchToNotesAndBack() {
        board()
        rule.onNodeWithText(NamesCopy.FILTER_CHANGED, substring = true).performClick()
        rule.onNodeWithText(NamesCopy.SEGMENT_NOTES).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(NamesCopy.FILTER_CHANGED, substring = true).assertDoesNotExistCompat()
        rule.onNodeWithText(NamesCopy.SEGMENT_BOARD).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(NamesCopy.FILTER_CHANGED, substring = true).assertIsSelected()
        rule.onNodeWithText(NamesCopy.FILTER_ALL, substring = true).assertIsNotSelected()
    }

    @Test
    fun aSixthComparePickSaysWhyItIsRefused() {
        board(seed = BoardSeed(selected = listOf("AAPL", "MSFT", "NVDA", "AMZN", "GOOGL")))
        rule.onNodeWithText(NamesCopy.COMPARE_MAX).assertDoesNotExistCompat()
        rule.onNodeWithText("COST").performScrollTo().performClick()
        rule.onNodeWithText(NamesCopy.COMPARE_MAX).assertExists().assertIsLiveRegion()
        assertTrue(HapticKind.Reject in PreviewHaptics.log)
        // Un-picking one clears the reason.
        rule.onNodeWithText("AAPL").performScrollTo().performClick()
        rule.onNodeWithText(NamesCopy.COMPARE_MAX).assertDoesNotExistCompat()
    }

    @Test
    fun compareIsHiddenUntilItIsWired() {
        board(onOpenCompare = null)
        rule.onNodeWithText(NamesCopy.COMPARE).assertDoesNotExistCompat()
    }

    @Test
    fun writeANoteFocusesTheNewestNote() {
        name(NamesFixtures.detail, focusNote = true)
        rule.waitForIdle()
        rule.onNode(isFocused()).assertExists()
    }

    @Test
    fun everyRowsThreeDotsOpenTheSheetOfTheLongPress() {
        board()
        rule.onNodeWithContentDescription("More for NVIDIA").performClick()
        rule.waitForIdle()
        assertTrue("the dots never open the company", opened.isEmpty())
        rule.onNodeWithText(NamesCopy.COMPARE_WITH).performClick()
        assertEquals(listOf("NVDA"), compared)
    }

    @Test
    fun everyCompanysScoreOpensHowItIsWorkedOut() {
        board(seed = BoardSeed(sort = BoardSort.Ticker))
        rule.onNodeWithContentDescription("Score 6 of 8 for Apple. How it is worked out").performClick()
        rule.onNodeWithText("Did sales grow?", substring = true, useUnmergedTree = true).assertExists()
        rule.onNodeWithText("Yes: \$416B, was \$391B", substring = true, useUnmergedTree = true).assertExists()
    }

    @Test
    fun aListThatCannotBeExportedSaysWhy() {
        val messages = mutableListOf<String>()
        board(seed = BoardSeed(sheet = SHEET_MORE), onExport = { Result.failure(IllegalStateException("No connection.")) }, messages = messages)
        rule.onNodeWithText("Export my list (CSV file)").performClick()
        rule.waitUntil(5_000) { messages.isNotEmpty() }
        assertEquals(listOf("No connection."), messages)
    }

    @Test
    fun compareOpensThePageThatPicksCompanies() {
        var asked = 0
        board(onOpenCompare = { asked++ })
        rule.onNodeWithText(NamesCopy.COMPARE).performClick()
        assertEquals(1, asked)
    }

    @Test
    fun theReasonForACompanyIsWrittenShownAndChangedInOnePlace() {
        val saves = mutableListOf<Pair<String, String>>()
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                NamesFixtures.Clocked {
                    // Not followed, and with a Deep Dive: the box is there all the same.
                    NameScreen(
                        padding = PaddingValues(), ticker = "AAPL", detail = NamesFixtures.detail, following = false, now = NamesFixtures.now,
                        onSaveNote = { key, text -> saves += key to text; true },
                    )
                }
            }
        }
        rule.onNodeWithText(Words.THESIS_WRITE).assertExists()
        rule.onNodeWithText(CompanyCopy.WHY_WRITE).performScrollTo().performClick()
        rule.onNode(isFocused()).performTextInput("People keep their phones.")
        // Closing the editor before the autosave ran still saves.
        rule.onNodeWithText(CompanyCopy.WHY_DONE).performScrollTo().performClick()
        rule.mainClock.advanceTimeBy(3_000)
        rule.waitForIdle()
        assertEquals(listOf("company:AAPL" to "People keep their phones."), saves)
        rule.onNodeWithText("People keep their phones.").assertExists()
        rule.onNodeWithText(CompanyCopy.WHY_CHANGE).assertExists()
    }

    @Test
    fun doMoreOffersEveryToolForThisCompany() {
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                NamesFixtures.Clocked {
                    NameScreen(
                        padding = PaddingValues(), ticker = "AAPL", detail = NamesFixtures.detail, following = true, now = NamesFixtures.now,
                        companyName = "Apple Inc.",
                        onOpenReport = { opened += it },
                        onCompareWith = { opened += "compare" }, onStressTest = { opened += "stress" }, onWorth = { opened += "worth" },
                        onBuildReport = { opened += "pick" },
                    )
                }
            }
        }
        rule.onNodeWithText("DO MORE WITH APPLE").assertIsHeading()
        listOf(CompanyCopy.DO_COMPARE, Words.STRESS_TEST, Words.WORTH).forEach { rule.onNodeWithText(it).performScrollTo().performClick() }
        rule.onNodeWithText(CompanyCopy.DO_OPEN_DEEP_DIVE_HOW).performScrollTo().performClick()
        rule.onNodeWithText(PeriodCopy.ANOTHER).performScrollTo().performClick()
        assertEquals(listOf("compare", "stress", "worth", "rep-aapl", "pick"), opened)
    }

    @Test
    fun rowOpensNameWithItsTicker() {
        board()
        rule.onNodeWithText("NVIDIA", substring = true).performClick()
        assertEquals(listOf("NVDA"), opened)
    }

    @Test
    fun removeNeedsConfirmAndCommitsAfterTheCollapse() {
        board(seed = BoardSeed(confirmRemove = "TSLA"))
        assertTrue(removed.isEmpty())
        rule.onNodeWithText(NamesCopy.REMOVE_CONFIRM).performClick()
        rule.waitForIdle()
        assertEquals(listOf("TSLA"), removed)
        assertTrue(HapticKind.Reject in PreviewHaptics.log)
    }

    @Test
    fun undoKeepsTheName() {
        board(seed = BoardSeed(confirmRemove = "TSLA"), undo = { _, _ -> true })
        rule.onNodeWithText(NamesCopy.REMOVE_CONFIRM).performClick()
        rule.waitForIdle()
        assertTrue(removed.isEmpty())
    }

    @Test
    fun removeCommitsWhenTheBoardLeavesBeforeTheSnackbarResolves() {
        // The snackbar never resolves: the user switches to Notes while it shows, so the board leaves composition.
        board(seed = BoardSeed(confirmRemove = "TSLA"), undo = { _, _ -> awaitCancellation() })
        rule.onNodeWithText(NamesCopy.REMOVE_CONFIRM).performClick()
        rule.waitForIdle()
        assertTrue(removed.isEmpty())
        rule.onNodeWithText(NamesCopy.SEGMENT_NOTES).performClick()
        rule.waitForIdle()
        assertEquals(listOf("TSLA"), removed)
    }

    @Test
    fun compareSelectionEndsOnCancelAndOnSystemBack() {
        board(seed = BoardSeed(selected = listOf("AAPL", "MSFT")))
        rule.onNodeWithText(NamesCopy.CANCEL).assertExists()
        rule.runOnIdle { runBlocking { assertTrue(PreviewBack.press()) } }
        rule.waitForIdle()
        rule.onNodeWithText(NamesCopy.CANCEL).assertDoesNotExistCompat()
        // Back is not claimed once selection is off: it goes to the shell again.
        rule.runOnIdle { assertEquals(0, PreviewBack.enabledCount) }
    }

    @Test
    fun emptyBoardFocusesTheFieldAndHidesRowActions() {
        board(watchlist = emptyList())
        rule.waitForIdle()
        rule.onNode(isFocused()).assertExists()
        rule.onNodeWithContentDescription(NamesCopy.SORT).assertDoesNotExistCompat()
        // Any US company can be compared, so Compare needs none on the list.
        rule.onNodeWithText(NamesCopy.COMPARE).assertExists()
    }

    @Test
    fun noteEditorWaitsForTheTrailAndShowsTheStoredNote() {
        val saves = mutableListOf<String>()
        val stored = NamesFixtures.notes.first().text
        // MainViewModel.openName publishes the cached detail first (empty trail on a first open), then the trail.
        val state = mutableStateOf(NamesFixtures.detail.copy(notesTrail = emptyList(), isLoading = true))
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) {
                NamesFixtures.Clocked {
                    NameScreen(
                        padding = PaddingValues(),
                        ticker = "AAPL",
                        detail = state.value,
                        following = true,
                        now = NamesFixtures.now,
                        onSaveNote = { _, text -> saves += text; true },
                    )
                }
            }
        }
        rule.onNodeWithText(stored).assertDoesNotExistCompat()
        rule.runOnIdle { state.value = NamesFixtures.detail }
        rule.waitForIdle()
        rule.onNodeWithText(stored).assertExists()
        rule.mainClock.advanceTimeBy(3_000)
        rule.waitForIdle()
        assertTrue("showing the stored note must not save it: $saves", saves.isEmpty())
    }

    @Test
    fun nameWithStoredReportOpensAndNeverBuilds() {
        name(NamesFixtures.detail)
        rule.onAllNodesWithText(NamesCopy.BUILD_REPORT).assertCountEquals(0)
        rule.onNodeWithText("re-run", substring = true, ignoreCase = true).assertDoesNotExistCompat()
        rule.onAllNodesWithText(NamesCopy.OPEN_REPORT).onLast().performScrollTo().performClick()
        assertEquals(listOf("rep-aapl"), opened)
        assertEquals(0, builds)
    }

    @Test
    fun nameWithStoredReportButNoSummaryStillOpens() {
        name(NamesFixtures.detailWarRoom)
        rule.onAllNodesWithText(NamesCopy.OPEN_REPORT).onLast().performScrollTo().performClick()
        assertEquals(listOf("rep-googl"), opened)
        assertEquals(0, builds)
    }

    @Test
    fun nameWithoutReportBuilds() {
        name(NamesFixtures.detailNoReport)
        rule.onAllNodesWithText(NamesCopy.OPEN_REPORT).assertCountEquals(0)
        rule.onAllNodesWithText(NamesCopy.BUILD_REPORT).onLast().performScrollTo().performClick()
        assertEquals(1, builds)
    }

    @Test
    fun companyWithoutReportShowsFiguresFilingsAndItsNote() {
        name(NamesFixtures.detailCompany)
        rule.onNodeWithText("Sales grew 2.7% to $182B in 2025").performScrollTo().assertExists()
        rule.onNodeWithText("Watch deposits and the card book.").performScrollTo().assertExists()
        rule.onNodeWithText(CompanyCopy.showAll(8)).performScrollTo().performClick()
        rule.onNodeWithText(CompanyCopy.SHOW_FEWER).performScrollTo().assertExists()
        rule.onAllNodesWithText(NamesCopy.BUILD_REPORT).assertCountEquals(2)
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun aCompanyNoteThatDidNotLoadHasNoEditorToWriteOverIt() {
        name(NamesFixtures.detailNoReport.copy(companyNoteUnread = true))
        rule.onNodeWithText(CompanyCopy.NOTE_UNREAD).performScrollTo().assertExists()
        assertEquals(0, rule.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().size)
        rule.onNodeWithText(CompanyCopy.TRY_AGAIN).performScrollTo().performClick()
        assertEquals(1, companyRetries)
    }

    @Test
    fun nameHeadingPagerAndTargets() {
        name(NamesFixtures.detail)
        rule.onNodeWithText("Apple Inc.").assertIsHeading()
        rule.onNodeWithText(NamesCopy.pagerCaption(2, 8)).assertExists()
        val actions = rule.onNodeWithContentDescription(NamesCopy.NEXT_NAME).fetchSemanticsNode().config.getOrNull(SemanticsActions.OnClick)
        assertTrue(actions != null)
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun unfollowAsksFirst() {
        val changes = mutableListOf<Boolean>()
        name(NamesFixtures.detail, onFollow = { changes += it })
        // A follow toggle, on while followed: "Following AAPL" (R-2), its state also said in words.
        val toggle = rule.onNodeWithContentDescription(NamesCopy.following("AAPL"))
        toggle.assertIsOn()
        assertEquals(NamesCopy.FOLLOWING, toggle.fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription))
        toggle.performClick()
        assertTrue(changes.isEmpty())
        rule.onNodeWithText(NamesCopy.REMOVE_CONFIRM).performClick()
        rule.waitForIdle()
        assertEquals(listOf(false), changes)
        assertTrue(HapticKind.ToggleOff in PreviewHaptics.log)
    }

    @Test
    fun swipePagesOnlyPastTheThreshold() {
        val moves = mutableListOf<String>()
        name(NamesFixtures.detail, onPrevious = { moves += "previous" }, onNext = { moves += "next" })
        val page = rule.onRoot()
        // A short drag springs back and pages nowhere.
        page.performTouchInput { swipe(center, center.copy(x = center.x - 40f), durationMillis = 200) }
        rule.waitForIdle()
        assertTrue(moves.isEmpty())
        page.performTouchInput { swipeLeft(startX = right - 10f, endX = left + 10f, durationMillis = 300) }
        rule.waitForIdle()
        page.performTouchInput { swipeRight(startX = left + 10f, endX = right - 10f, durationMillis = 300) }
        rule.waitForIdle()
        assertEquals(listOf("next", "previous"), moves)
    }

    @Test
    fun loadingShowsTheTickerAsHeading() {
        name(null)
        rule.onNodeWithText("AAPL").assertIsHeading()
        rule.onAllNodesWithText(NamesCopy.OPEN_REPORT).assertCountEquals(0)
    }

    private fun androidx.compose.ui.test.SemanticsNodeInteraction.assertDoesNotExistCompat() = assertDoesNotExist()
}
