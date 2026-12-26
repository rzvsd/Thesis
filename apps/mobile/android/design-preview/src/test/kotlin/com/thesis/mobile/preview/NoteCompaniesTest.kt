package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.NoteCopy
import com.thesis.mobile.ui.screens.HistoryScreen
import com.thesis.mobile.ui.screens.NameAnchor
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.screens.NamesScreen
import com.thesis.mobile.ui.screens.NoteCompanies
import com.thesis.mobile.ui.screens.NoteLinkTools
import com.thesis.mobile.ui.screens.TickerSearch
import com.thesis.mobile.preview.fixtures.ResearchFixtures
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** One note about several companies: linking them, opening them, and the note on the page of each. */
class NoteCompaniesTest {

    @get:Rule
    val rule = createComposeRule()

    private val jpm = NoteTrailEntry(
        companyNoteKey("JPM"), "JPM", "Safer than a car maker: steady deposits, no factory to feed.\n\n\$TSLA \$COST", "2026-11-22T10:00:00Z", null, null,
    )

    private fun tools(onOpenCompany: (String) -> Unit = {}, onOpenNote: (String, String) -> Unit = { _, _ -> }) = NoteLinkTools(
        search = TickerSearch(emptyList(), null) {},
        watchlist = NamesFixtures.watchlist,
        companyNames = NamesFixtures.companyNames,
        allNotes = NamesFixtures.notes + jpm,
        onOpenCompany = onOpenCompany,
        onOpenNote = onOpenNote,
    )

    @Test
    fun aCompanyInANoteOpensAndCanBeTakenOut() {
        var text by mutableStateOf(jpm.text)
        var opened: String? = null
        rule.setContent {
            ThesisTheme(mode = ThemeMode.Light) { NamesFixtures.Clocked { NoteCompanies("JPM", text, tools(onOpenCompany = { opened = it }), { text = it }) } }
        }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithContentDescription(NoteCopy.open("Tesla")).performClick()
        rule.runOnIdle { assertEquals("TSLA", opened) }
        rule.onNodeWithText(NoteCopy.CHANGE_COMPANIES).performClick()
        rule.onNodeWithContentDescription(NoteCopy.takeOut("Tesla")).performClick()
        rule.runOnIdle { assertEquals("Safer than a car maker: steady deposits, no factory to feed.\n\n\$COST", text) }
    }

    @Test
    fun aNoteShowsOnTheOtherCompanysPageAndOpensThere() {
        var opened: Pair<String, String>? = null
        rule.setContent { ThesisTheme(mode = ThemeMode.Light) { Page("TSLA", tools(onOpenNote = { t, k -> opened = t to k })) } }
        rule.onNodeWithText("Safer than a car maker: steady deposits, no factory to feed.").assertExists()
        rule.onNodeWithText(NoteCopy.OPEN_NOTE).performScrollTo().performClick()
        rule.runOnIdle { assertEquals("JPM" to companyNoteKey("JPM"), opened) }
    }

    @Composable
    private fun Page(ticker: String, tools: NoteLinkTools) = NamesFixtures.Clocked {
        val company = NamesFixtures.detailCompany
        NameScreen(
            padding = PaddingValues(top = 24.dp),
            ticker = ticker,
            detail = if (ticker == "JPM") company.copy(notesTrail = listOf(jpm)) else NamesFixtures.detailNoReport.copy(ticker = ticker, alerts = emptyList()),
            following = true,
            companyName = NamesFixtures.companyNames[ticker],
            now = NamesFixtures.now,
            onSaveNote = { _, _ -> true },
            noteLinks = tools,
            scrollTo = NameAnchor.Notes,
            onBack = {},
        )
    }

    @Test fun noteOnItsOwnPage() { renderScreen("links-note", glow = false) { Page("JPM", tools()) } }
    @Test fun noteOnTheOtherPage() { renderScreen("links-from-other", glow = false) { Page("TSLA", tools()) } }
    @Test fun notesList() { renderScreen("links-list", glow = false) { Companies(segment = 1) } }
    /** A followed company without a Deep Dive carries the label. */
    @Test fun companies() { renderScreen("links-companies", glow = false) { Companies(segment = 0) } }
    @Test fun historyOfOneYear() {
        renderScreen("links-history-year", glow = false) {
            ResearchFixtures.Fixed {
                HistoryScreen(
                    historyItems = ResearchFixtures.history, onBack = {}, onOpenReport = {},
                    companyNames = ResearchFixtures.companyNames, filingPeriods = ResearchFixtures.filingPeriods,
                    notedReportIds = ResearchFixtures.noted, initialYear = 2026, clock = ResearchFixtures.clock,
                )
            }
        }
    }

    @Composable
    private fun Companies(segment: Int) = NamesFixtures.Clocked {
        NamesScreen(
            padding = PaddingValues(top = 24.dp), watchlist = listOf("JPM", "AAPL", "TSLA"), monitorSnapshots = NamesFixtures.snapshots,
            alerts = emptyList(), onRefresh = {}, onAddTicker = {}, onRemoveTicker = {}, onRunDeepDive = {}, onOpenResearch = {},
            onImportHoldingsCsv = { Result.success(NamesFixtures.importResult) },
            allNotes = NamesFixtures.notes + jpm, companyNames = NamesFixtures.companyNames, now = NamesFixtures.now, initialSegment = segment,
        )
    }
}
