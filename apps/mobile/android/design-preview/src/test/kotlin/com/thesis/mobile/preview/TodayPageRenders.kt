package com.thesis.mobile.preview

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.TodayDateDetail
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.today.TodayPage
import org.junit.Test

/** The Today page, its calendar and a date's sheet. Run: render.sh '^page-' */
class TodayPageRenders {

    private val full = PhoneSpec.FULL_PAGE_HEIGHT_DP
    private val narrow = PhoneSpec.NARROW_WIDTH_DP
    private val dark = listOf(PreviewTheme.DARK)

    @Test fun page() { renderScreen("page-today") { TodayPagePreview() } }
    @Test fun pageFull() { renderScreen("page-today-full", heightDp = full, glow = false) { TodayPagePreview(TodayPageFixtures.quiet) } }
    @Test fun pageResultsFull() {
        renderScreen("page-today-results-full", heightDp = full, glow = false) {
            TodayPagePreview(TodayPageFixtures.results, memory = TodayPageFixtures.resultsMemory, clock = TodayPageFixtures.resultsClock)
        }
    }
    @Test fun pageNarrow() { renderScreen("page-today-360", widthDp = narrow, themes = dark) { TodayPagePreview() } }
    /** A small phone with large text down to the last door (the quiet day, which is short enough for the frame). */
    @Test fun pageNarrow2xEnd() {
        renderScreen("page-today-360-2_0x-end", widthDp = narrow, heightDp = 3_600, fontScale = 2f, glow = false, themes = dark) { TodayPagePreview(TodayPageFixtures.quiet) }
    }
    @Test fun pageEmpty() { renderScreen("page-today-no-companies") { TodayPagePreview(TodayPageFixtures.noCompanies) } }
    @Test fun pageLoading() { renderScreen("page-today-loading") { TodayPagePreview(null, refreshing = true) } }
    @Test fun pageError() { renderScreen("page-today-error") { TodayPagePreview(null, failed = true) } }
    @Test fun pageNarrow2x() { renderScreen("page-today-360-2_0x", widthDp = narrow, heightDp = full, fontScale = 2f, glow = false, themes = dark) { TodayPagePreview() } }

    /** The page arriving: the headline rises, the ranges come up, the bead lands. */
    @Test fun pageArrives() {
        for (ms in listOf(100L, 300L, 600L, 1_000L)) renderScreen("page-today-arrives-$ms", settleMs = ms, frameMs = 16, themes = dark) { TodayPagePreview() }
    }

    @Test fun calendar() { renderScreen("page-calendar", glow = false) { TodayCalendarPreview() } }
    @Test fun calendarNarrow2x() { renderScreen("page-calendar-360-2_0x", widthDp = narrow, heightDp = full, fontScale = 2f, glow = false, themes = dark) { TodayCalendarPreview() } }

    @Test fun dateFed() { renderScreen("page-date-fed", glow = false) { Sheet("fed-notes:2026-12-30") } }
    @Test fun dateResults() { renderScreen("page-date-results", glow = false, themes = dark) { Sheet("results:JPM") } }

    @Composable
    private fun Sheet(id: String) = TodayPageLocals {
        val page = TodayPage(TodayPageFixtures.view, TodayPageFixtures.clock.instant(), TodayPageFixtures.zone, LocalFmt.current)
        val event = page.event(id)!!
        Column(Modifier.fillMaxSize().background(LocalThesisPalette.current.surface).padding(16.dp)) {
            TodayDateDetail(page, event, emptyList(), emptySet(), {}, { _, _ -> }, {})
        }
    }
}
