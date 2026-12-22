package com.thesis.mobile.preview

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayCalendarPreview
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.preview.fixtures.TodayStoryPreview
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.TodayDateDetail
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.today.TodayPage
import org.junit.Test

/** The Today page, its calendar, a date's sheet and the story's cards. Run: render.sh '^page-' */
class TodayPageRenders {

    private val full = PhoneSpec.FULL_PAGE_HEIGHT_DP
    private val narrow = PhoneSpec.NARROW_WIDTH_DP
    private val dark = listOf(PreviewTheme.DARK)

    @Test fun page() { renderScreen("page-today") { TodayPagePreview() } }
    @Test fun pageFull() { renderScreen("page-today-full", heightDp = full, glow = false) { TodayPagePreview(TodayPageFixtures.quiet) } }
    @Test fun pageEmpty() { renderScreen("page-today-no-companies") { TodayPagePreview(TodayPageFixtures.noCompanies) } }
    @Test fun pageLoading() { renderScreen("page-today-loading") { TodayPagePreview(null, refreshing = true) } }
    @Test fun pageError() { renderScreen("page-today-error") { TodayPagePreview(null, failed = true) } }
    @Test fun pageNarrow2x() { renderScreen("page-today-360-2_0x", widthDp = narrow, heightDp = full, fontScale = 2f, glow = false, themes = dark) { TodayPagePreview() } }

    @Test fun calendar() { renderScreen("page-calendar", glow = false) { TodayCalendarPreview() } }
    @Test fun calendarNarrow2x() { renderScreen("page-calendar-360-2_0x", widthDp = narrow, heightDp = full, fontScale = 2f, glow = false, themes = dark) { TodayCalendarPreview() } }

    @Test fun dateFed() { renderScreen("page-date-fed", glow = false) { Sheet("fed-notes") } }
    @Test fun dateResults() { renderScreen("page-date-results", glow = false, themes = dark) { Sheet("results:JPM") } }

    @Test fun storyNews() { story("news", 0) }
    @Test fun storyResults() { story("results", 0, TodayPageFixtures.results) }
    @Test fun storyQuiet() { story("quiet", 0, TodayPageFixtures.quiet) }
    @Test fun storyNoCompanies() { story("no-companies", 0, TodayPageFixtures.noCompanies) }
    @Test fun storyCompanies() { story("companies", 1) }
    @Test fun storyComing() { story("coming", 2) }
    @Test fun storyDates() { story("dates", 3) }
    @Test fun storyDone() { story("done", 4) }
    @Test fun storyNarrow2x() {
        renderScreen("page-story-dates-360-2_0x", widthDp = narrow, heightDp = 780, fontScale = 2f, glow = false, themes = dark) { TodayStoryPreview(startAt = 3) }
    }

    private fun story(name: String, step: Int, view: TodayView = TodayPageFixtures.view) {
        renderScreen("page-story-$name", glow = false, themes = dark) { TodayStoryPreview(view, startAt = step) }
    }

    @Composable
    private fun Sheet(id: String) = TodayPageLocals {
        val page = TodayPage(TodayPageFixtures.view, TodayPageFixtures.clock.instant(), TodayPageFixtures.zone, LocalFmt.current)
        val event = page.event(id)!!
        Column(Modifier.fillMaxSize().background(LocalThesisPalette.current.surface).padding(16.dp)) {
            TodayDateDetail(page, event, emptyList(), emptySet(), {}, { _, _ -> }, {})
        }
    }
}
