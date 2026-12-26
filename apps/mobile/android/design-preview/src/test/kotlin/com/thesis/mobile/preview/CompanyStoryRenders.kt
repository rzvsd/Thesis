package com.thesis.mobile.preview

import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.preview.fixtures.CompanyStoriesPreview
import com.thesis.mobile.preview.fixtures.CompanyStoryFixtures
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import org.junit.Test

/** The weekly company stories and their button on Today. The pages look the same in both themes. Run: render.sh '^weekly-' */
class CompanyStoryRenders {
    private val dark = listOf(PreviewTheme.DARK)

    /** Bars, bars below zero, a figure, a letter, the end. */
    @Test
    fun pages() = repeat(5) { i ->
        renderScreen("weekly-${i + 1}", glow = false, settleMs = 1700) { CompanyStoriesPreview(startAt = i) }
    }

    @Test
    fun manyPages() = listOf(5, 16).forEach { i ->
        renderScreen("weekly-many-${i + 1}", glow = false, themes = dark, settleMs = 1700) { CompanyStoriesPreview(CompanyStoryFixtures.month, startAt = i) }
    }

    @Test
    fun longest() = repeat(2) { i ->
        renderScreen("weekly-long-${i + 1}", glow = false, themes = dark, settleMs = 1700) { CompanyStoriesPreview(CompanyStoryFixtures.long, startAt = i) }
        renderScreen("weekly-long-360-1_3x-${i + 1}", widthDp = 360, heightDp = 780, fontScale = 1.3f, glow = false, themes = dark, settleMs = 1700) {
            CompanyStoriesPreview(CompanyStoryFixtures.long, startAt = i)
        }
        // The whole of it, as after scrolling.
        renderScreen("weekly-long-360-1_3x-${i + 1}-full", widthDp = 360, heightDp = 1500, fontScale = 1.3f, glow = false, themes = dark, settleMs = 1700) {
            CompanyStoriesPreview(CompanyStoryFixtures.long, startAt = i)
        }
        renderScreen("weekly-side-${i + 1}", widthDp = 800, heightDp = 360, glow = false, themes = dark, settleMs = 1700) { CompanyStoriesPreview(startAt = i) }
    }

    @Test
    fun narrow() = repeat(5) { i ->
        renderScreen("weekly-360-1_3x-${i + 1}", widthDp = 360, heightDp = 780, fontScale = 1.3f, glow = false, themes = dark, settleMs = 1700) {
            CompanyStoriesPreview(CompanyStoryFixtures.month, startAt = if (i == 4) 16 else i)
        }
    }

    @Test fun onToday() { today("new", CompanyStoryFixtures.view) }
    @Test fun onTodayAllSeen() { today("seen", CompanyStoryFixtures.view, CompanyStoryFixtures.view.stories.map { it.id }.toSet()) }
    @Test fun onTodayFirst() { today("first", CompanyStoryFixtures.none) }
    @Test
    fun onTodayNarrow() = listOf(1.3f, 2f).forEach { scale ->
        renderScreen("weekly-today-360-${scale.toInt()}", widthDp = 360, heightDp = 780, fontScale = scale, themes = dark) { TodayPagePreview(TodayPageFixtures.quiet, stories = CompanyStoryFixtures.view) }
    }

    private fun today(name: String, stories: StoriesView, seen: Set<String> = emptySet()) =
        renderScreen("weekly-today-$name") { TodayPagePreview(TodayPageFixtures.quiet, stories = stories, storiesSeen = seen) }
}
