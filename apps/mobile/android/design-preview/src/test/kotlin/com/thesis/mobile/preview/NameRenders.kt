package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.screens.LocalNameSeed
import com.thesis.mobile.ui.screens.NamePager
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.screens.NameSeed
import com.thesis.mobile.ui.screens.filingsFigures
import com.thesis.mobile.ui.screens.filingsKpis
import com.thesis.mobile.ui.screens.filingsSource
import com.thesis.mobile.ui.screens.monitorTiles
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Name (5.11) with fixture data: with and without a report, change summary, notes trail, carry forward, War Room,
 * Pro and non-Pro, loading and error, a SourceSheet, the remove confirm, the five years, the reports selection, and
 * the 1.3x / 2.0x / 360 dp / full-page variants. Run: render.sh '^name-'
 */
class NameRenders {

    private val statusBar = PaddingValues(top = 24.dp)

    @Composable
    private fun Name(
        detail: NameDetailView? = NamesFixtures.detail,
        ticker: String = detail?.ticker ?: "AAPL",
        following: Boolean = true,
        error: String? = null,
        warRoomId: String? = null,
        warRoomLive: Boolean = false,
        pager: NamePager? = NamePager(4, 8),
        seed: NameSeed = NameSeed(),
        score: CompanyScore? = NamesFixtures.scores[ticker],
    ) {
        NamesFixtures.Clocked {
            CompositionLocalProvider(LocalNameSeed provides seed) {
                NameScreen(
                    padding = statusBar,
                    ticker = ticker,
                    detail = detail,
                    following = following,
                    error = error,
                    companyName = NamesFixtures.companyNames[ticker],
                    score = score,
                    lastVisitAtMs = NamesFixtures.lastVisitAtMs,
                    warRoomId = warRoomId,
                    warRoomLive = warRoomLive,
                    journal = NamesFixtures.journal,
                    pager = pager,
                    now = NamesFixtures.now,
                    onPrevious = {},
                    onNext = {},
                    onSeeAlerts = {},
                    onSaveNote = { _, _ -> true },
                    onCompareWith = {},
                    onStressTest = {},
                    onWorth = {},
                    onBack = {},
                )
            }
        }
    }

    @Test fun full() { renderScreen("name-full") { Name() } }

    /** Rubric M3: the in-app Reduce motion toggle. */
    @Test fun fullReduced() { renderScreen("name-full-reduced", reducedMotion = true) { Name() } }

    @Test fun fullPage() { renderScreen("name-full-page", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) { Name() } }

    /** A company without a Deep Dive: figures and filings from the SEC, and a note of its own. */
    @Test fun company() { renderScreen("name-company", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) { Name(NamesFixtures.detailCompany) } }

    @Test fun companyLarge() {
        renderScreen("name-company-2x", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP, fontScale = 2f, themes = listOf(PreviewTheme.entries.first())) {
            Name(NamesFixtures.detailCompany)
        }
    }

    @Test fun companyFailed() {
        renderScreen("name-company-failed", themes = listOf(PreviewTheme.entries.first())) {
            Name(NamesFixtures.detailNoReport.copy(companyLoad = CompanyLoad.Failed))
        }
    }

    @Test fun fullPageYears() {
        renderScreen("name-full-page-years", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP, themes = listOf(PreviewTheme.entries.first())) {
            Name(seed = NameSeed(showYears = true, selectReports = listOf("rep-aapl")))
        }
    }

    /**
     * The contract fixture's history, shaped as a live report sends it ("2025-FY", percent margins): From the
     * filings reads 32.2% (+0.4 points), never 3,220.0%, and the years table reads 2025, not 2025-FY.
     */
    @Test fun contractHistory() {
        val f = filingsFigures(NamesFixtures.contractAnnual)!!
        val op = filingsKpis(f)[2]
        assertEquals("Operating margin, 2025", op.label)
        assertEquals("32.2%", op.value)
        assertEquals("+0.4 points", op.delta)
        val detail = NamesFixtures.detail.copy(summary = NamesFixtures.summary.copy(annualHistory = NamesFixtures.contractAnnual))
        renderScreen("name-contract-history", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) {
            Name(detail = detail, seed = NameSeed(showYears = true))
        }
    }

    @Test fun narrow() { renderScreen("name-360", widthDp = PhoneSpec.NARROW_WIDTH_DP) { Name() } }

    @Test fun font13() { renderScreen("name-font130", fontScale = 1.3f) { Name() } }

    @Test fun font20() { renderScreen("name-font200", fontScale = 2.0f) { Name() } }

    @Test fun firstReport() {
        renderScreen("name-first-report", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) { Name(detail = NamesFixtures.detailFirstReport) }
    }

    @Test fun carryForward() {
        renderScreen("name-carry-forward", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) { Name(detail = NamesFixtures.detailCarryForward) }
    }

    @Test fun noReport() {
        renderScreen("name-no-report", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) { Name(detail = NamesFixtures.detailNoReport) }
    }

    @Test fun warRoom() {
        renderScreen("name-war-room", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) {
            Name(detail = NamesFixtures.detailWarRoom, warRoomId = "wr-googl")
        }
    }

    @Test fun warRoomLive() {
        renderScreen("name-war-room-live", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP) {
            Name(detail = NamesFixtures.detailWarRoomLive, warRoomId = "wr-googl", warRoomLive = true)
        }
    }

    @Test fun warRoomLiveReduced() {
        renderScreen("name-war-room-live-reduced", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP, reducedMotion = true) {
            Name(detail = NamesFixtures.detailWarRoomLive, warRoomId = "wr-googl", warRoomLive = true)
        }
    }

    @Test fun reportsSelecting() {
        renderScreen("name-reports-select", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP, themes = listOf(PreviewTheme.entries.first())) {
            // A shorter page (no change summary, no five years, non-Pro), so Reports is inside the 2400 dp frame.
            val short = NamesFixtures.detail.copy(
                summary = NamesFixtures.detail.summary?.copy(changeSummary = null, annualHistory = emptyList()),
            )
            Name(detail = short, seed = NameSeed(selectReports = listOf("rep-aapl")))
        }
    }

    @Test fun trailLoading() {
        renderScreen("name-trail-loading", heightDp = PhoneSpec.FULL_PAGE_HEIGHT_DP, themes = listOf(PreviewTheme.entries.first())) {
            Name(detail = NamesFixtures.detail.copy(notesTrail = emptyList(), isLoading = true))
        }
    }

    @Test fun notFollowed() { renderScreen("name-not-followed") { Name(following = false, pager = null) } }

    @Test fun loading() { renderScreen("name-loading") { Name(detail = null) } }

    @Test fun error() { renderScreen("name-error") { Name(detail = null, error = "The server did not answer in 20 seconds.") } }

    @Test fun scoreSource() {
        val score = NamesFixtures.scores["AAPL"]
        val info = monitorTiles(NamesFixtures.detail, NamesFixtures.lastVisitAtMs, NamesFixtures.now, NamesFixtures.fmt, ZoneOffset.UTC, score)[0].second
        renderScreen("name-source-score") { Name(seed = NameSeed(source = info)) }
    }

    @Test fun scoreSourceOfABank() {
        val score = NamesFixtures.scores.getValue("JPM")
        val info = monitorTiles(NamesFixtures.detail, NamesFixtures.lastVisitAtMs, NamesFixtures.now, NamesFixtures.fmt, ZoneOffset.UTC, score)[0].second
        renderScreen("name-source-score-bank") { Name(seed = NameSeed(source = info)) }
    }

    @Test fun noScore() {
        renderScreen("name-no-score", fontScale = 2.0f) { Name(NamesFixtures.detailNoReport, score = CompanyScore.TooFewNumbers) }
    }

    @Test fun filingSource() {
        val info = filingsSource(filingsFigures(NamesFixtures.annual)!!, 2)
        renderScreen("name-source-margin") { Name(seed = NameSeed(source = info)) }
    }

    @Test fun removeConfirm() { renderScreen("name-remove-confirm") { Name(seed = NameSeed(confirmRemove = true)) } }

    @Test fun moreSheet() { renderScreen("name-more-sheet") { Name(seed = NameSeed(moreOpen = true)) } }
}
