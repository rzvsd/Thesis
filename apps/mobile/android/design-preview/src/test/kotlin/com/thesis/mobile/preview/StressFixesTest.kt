package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.DcfChoice
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.preview.fixtures.AccountFixtures
import com.thesis.mobile.preview.fixtures.ChecksFixtures
import com.thesis.mobile.preview.fixtures.ResearchFixtures
import com.thesis.mobile.preview.fixtures.ResearchToolsFixtures
import com.thesis.mobile.preview.fixtures.ShellFixtures
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.copy.DcfCopy
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.navigation.ShellTab
import com.thesis.mobile.ui.screens.ChecksPanel
import com.thesis.mobile.ui.screens.ChecksSeed
import com.thesis.mobile.ui.screens.CompanyField
import com.thesis.mobile.ui.screens.DcfScreen
import com.thesis.mobile.ui.screens.DeepDiveOfferScreen
import com.thesis.mobile.ui.screens.DeepDiveScreen
import com.thesis.mobile.ui.screens.DeleteAccountControl
import com.thesis.mobile.ui.screens.OnboardingScreen
import com.thesis.mobile.ui.screens.RecoveryCodeSection
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.RefusedNote
import com.thesis.mobile.ui.screens.TickerSearch
import com.thesis.mobile.ui.screens.rememberChecksPanelState
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.shell.ShellActions
import com.thesis.mobile.ui.shell.ThesisShell
import com.thesis.mobile.ui.theme.PaperLight
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** What the customer journeys of 27 December 2026 found on the screens, one test each. */
class StressFixesTest {

    @get:Rule
    val rule = createComposeRule()

    @Composable
    private fun Phone(widthDp: Int, heightDp: Int, fontScale: Float = 1f, content: @Composable () -> Unit) =
        CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                Box(Modifier.requiredSize(widthDp.dp, heightDp.dp)) { content() }
            }
        }

    /** On an Arabic or Hebrew phone the first choice is on the right, and its dark pill has to be there too. */
    @Test
    fun theDarkPillLiesUnderTheChosenWordInBothDirections() {
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    SegmentedControl(listOf("Year", "Quarter"), 0, {}, Modifier.width(300.dp).testTag("switch"))
                }
            }
        }
        val pixels = rule.onNodeWithTag("switch").captureToImage().toPixelMap()
        // Beside the words, in the middle of the height.
        assertEquals(PaperLight.selectedFill, pixels[pixels.width * 9 / 10, pixels.height / 2])
        assertEquals(false, PaperLight.selectedFill == pixels[pixels.width / 10, pixels.height / 2])
    }

    @Test
    fun whyACheckWasNotSavedIsInSightAtTheLargestText() {
        rule.setContent {
            Phone(320, 640, fontScale = 2f) {
                ChecksPanel(
                    rememberChecksPanelState(ChecksSeed(metric = CheckMetric.OperatingMargin, typed = "42.5", error = AppMessages.NO_CONNECTION)),
                    ChecksFixtures.none, onSave = { null }, onSaved = {},
                )
            }
        }
        rule.onNodeWithText(AppMessages.NO_CONNECTION).assertIsDisplayed()
    }

    @Test
    fun aCodeThatIsTooShortSaysHowMuchIsMissing() {
        rule.setContent {
            Phone(360, 800) { RecoveryCodeSection(AccountFixtures.CODE, backedUp = true, onUse = { _, _ -> }, initiallyTyping = true) }
        }
        val field = rule.onNode(hasSetTextAction())
        field.performTextInput("7K2M-9QXA-0123-4567-89AB-CDEF")
        rule.onNodeWithText("24 of 26 characters").assertIsDisplayed()
        rule.onNodeWithText(AccountCopy.CODE_USE_CONFIRM).assertIsNotEnabled()
        field.performTextReplacement("7K2M-9QXA-0123-4567-89AB-CDEF-GU")
        rule.onNodeWithText("A recovery code never has the letter U. Check it again.").assertIsDisplayed()
        field.performTextReplacement("7K2M—9QXA—0123—4567—89AB—CDEF—GH")
        rule.onNodeWithText(AccountCopy.CODE_USE_CONFIRM).assertIsEnabled()
    }

    @Test
    fun searchOnTheKeyboardNeverGuessesACompany() {
        val picked = mutableListOf<String>()
        val found = listOf(TickerSearchItem("TV", "Grupo Televisa", "NYSE"), TickerSearchItem("V", "Visa Inc.", "NYSE"))
        rule.setContent {
            Phone(360, 800) {
                CompanyField("Company", "Add", "Type a name.", TickerSearch(found, "VISA") {}, emptyList(), emptyMap(), { t, _ -> picked += t })
            }
        }
        val field = rule.onNode(hasSetTextAction())
        field.performTextInput("Visa")
        field.performImeAction()
        assertEquals(emptyList<String>(), picked)
        rule.onNodeWithText("Tap the company you mean in the list above.").assertIsDisplayed()
        field.performTextReplacement("V")
        field.performImeAction()
        assertEquals(listOf("V"), picked)
    }

    private fun lines(text: String): Int {
        val found = mutableListOf<TextLayoutResult>()
        rule.onNodeWithText(text, useUnmergedTree = true).performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(found) }
        return found.single().lineCount
    }

    @Test
    fun theWeekButtonsStayWholeAtTheLargestText() {
        rule.setContent { Phone(320, 1_200, fontScale = 2f) { TodayCalendarPreview() } }
        for (label in listOf("21 Dec to 1 Jan", "4 Jan to 15 Jan", "18 Jan to 29 Jan", "Companies")) assertEquals(label, 1, lines(label))
    }

    @Test
    fun theNewestMarkStaysWholeAtTheLargestText() {
        val state = ShellFixtures.state.copy(
            deepDivePeriods = PeriodsState("AAPL", DeepDivePickRenders.APPLE.choices!!.copy(newest = "2025-FY")),
            reportHistory = listOf(ReportHistoryItem("r1", "j1", "deep_dive", "AAPL", "2026-11-02T10:00:00Z", "2025-FY")),
        )
        rule.setContent {
            Phone(320, 1_600, fontScale = 2f) {
                ThesisShell(state = state, navigator = ShellFixtures.navigator(ShellTab.Research, Destination.DeepDivePick("AAPL"), null), actions = object : ShellActions {})
            }
        }
        for (label in listOf("Newest", "2025", "You have it")) assertEquals(label, 1, lines(label))
    }

    @Test
    fun aPriceWithTwoMeaningsIsNotUsedBeforeThePersonSaysWhich() {
        var choice by mutableStateOf(DcfChoice())
        rule.setContent {
            Phone(360, 6_000) {
                ResearchFixtures.Fixed {
                    DcfScreen("AAPL", ResearchToolsFixtures.dcf("AAPL"), choice, { choice = it }, onOtherCompany = {}, onCompare = {}, onRetry = {}, onBack = {})
                }
            }
        }
        val field = rule.onNode(hasSetTextAction() and hasText(DcfCopy.PRICE_FIELD))
        field.performScrollTo().performTextReplacement("1.250")
        rule.onNodeWithText("Write 1250 or 1.25.", substring = true).assertExists()
        assertEquals(null, choice.price)
        field.performTextReplacement("1250")
        assertEquals(1250.0, choice.price!!, 0.0)
    }

    @Test
    fun theFirstPageSaysWhereARecoveryCodeGoes() {
        var asked = 0
        var link by mutableStateOf(false)
        rule.setContent { Phone(412, 915) { OnboardingScreen(AccountFixtures.API, onComplete = {}, onUseCode = if (link) { { asked++ } } else null) } }
        rule.onNodeWithText(AccountCopy.HAVE_CODE_WHERE).assertIsDisplayed()
        link = true
        rule.onNodeWithText(AccountCopy.HAVE_CODE).performClick()
        assertEquals(1, asked)
    }

    /** R-2: a note the server never takes must not lock the person to this phone's code. */
    @Test
    fun notesThatCantBeSavedAreShownBeforeAnotherCodeIsUsed() {
        val gone = RefusedNote("r-1", "MSFT", "Cloud grows faster than I thought", tooLong = false)
        val long = RefusedNote("r-2", "AAPL", "Services. ".repeat(1_100), tooLong = true)
        var left by mutableStateOf(emptyList<RefusedNote>())
        val used = mutableListOf<String>()
        rule.setContent {
            Phone(360, 800) {
                RecoveryCodeSection(
                    AccountFixtures.CODE, backedUp = true, initiallyTyping = true, leavesNotes = left,
                    onUse = { _, done -> left = listOf(gone, long); done(OfflineCopy.codeNotesRefused(2)) },
                    onUseAnyway = { typed, done -> used += typed; done(null) },
                )
            }
        }
        rule.onNode(hasSetTextAction()).performTextInput(AccountFixtures.CODE)
        rule.onNodeWithText(AccountCopy.CODE_USE_CONFIRM).performClick()
        rule.onNodeWithText(OfflineCopy.codeNotesRefused(2), substring = true).assertExists()
        rule.onNodeWithText(gone.text).assertExists()
        rule.onNodeWithText(OfflineCopy.NOTE_TOO_LONG).assertExists()
        rule.onAllNodesWithText(OfflineCopy.NOTE_COPY)[0].performScrollTo().performClick()
        rule.onNodeWithText(OfflineCopy.NOTE_COPIED).assertExists()
        rule.onNodeWithText(OfflineCopy.CODE_USE_ANYWAY).assertIsDisplayed().performClick()
        rule.waitForIdle()
        assertEquals(1, used.size)
    }

    /** R-6: a refusal at Buy is the server's sentence, not a question about the connection. */
    @Test
    fun aRefusalAtBuyIsSaidInTheServersWords() {
        val said = "A new Deep Dive can't be started for this company yet."
        val offer = DeepDiveOffer("AAPL", OfferStep.ForSale, "€9.99").failedWith(ProductApiException(403, said, "deep_dive_not_available"))
        rule.setContent { Phone(412, 915) { DeepDiveOfferScreen(offer, onBuy = {}, onCheckAgain = {}) } }
        rule.onNodeWithText(said, substring = true).assertExists()
    }

    @Test
    fun theErrorPageBringsABoughtDeepDiveBack() {
        var order = ""
        rule.setContent {
            Phone(412, 915) {
                DeepDiveScreen(
                    report = null, isLoading = false, errorMessage = "Your Deep Dive isn’t ready.",
                    reportNoteDraft = "", noteUpdatedAt = null, isSavingNote = false,
                    convictionTimeline = emptyList(), convictionTimelineError = null, oppositeCase = null,
                    oppositeCaseError = null, isGeneratingOppositeCase = false, onReportNoteChange = {},
                    onSaveReportNote = {}, onGenerateOppositeCase = {}, onRefreshConvictionTimeline = {},
                    scenarioResult = null, isRunningScenario = false, onRunScenario = { _, _, _ -> },
                    onSubmitReportFeedback = { _, _ -> }, onNotify = {}, watchlist = emptyList(),
                    onRetry = {}, onBack = {}, padding = PaddingValues(), onOpenScenarioStress = {}, webPage = null,
                    onFollowChange = {}, onRestore = { order = it },
                )
            }
        }
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE).performClick()
        rule.onNode(hasSetTextAction()).performTextInput("GPA.1234-5678-9012-34567")
        rule.onNodeWithText(DeepDiveOfferCopy.RESTORE_SEND).performClick()
        assertEquals("GPA.1234-5678-9012-34567", order)
    }

    @Test
    fun deletingSaysWhatHappensToBoughtDeepDives() {
        rule.setContent { Phone(412, 915) { DeleteAccountControl(onDelete = {}, initiallyOpen = true) } }
        rule.onNodeWithText(AccountCopy.DELETE_BOUGHT).assertIsDisplayed()
    }
}
