package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.today.LocalTodayClock
import com.thesis.mobile.ui.today.StoryKind
import com.thesis.mobile.ui.today.firstPage
import com.thesis.mobile.ui.today.pages
import com.thesis.mobile.ui.today.storyHues
import java.time.LocalDate

/**
 * The weekly company stories of the last four weeks, the newest first. What they say comes from the server; which pages
 * they make is worked out in ui/today/CompanyStories.kt. [followed] are the companies on Today, in their order.
 */
@Composable
fun CompanyStoriesScreen(
    view: StoriesView?,
    failed: Boolean,
    seen: Set<String>,
    followed: List<String>,
    padding: PaddingValues,
    onRefresh: () -> Unit,
    onSeen: (String) -> Unit,
    onOpenCompany: (String) -> Unit,
    onClose: () -> Unit,
    /** The page to open at; null: the first one that is new. */
    startAt: Int? = null,
) {
    val today = LocalDate.now(LocalTodayClock.current)
    LaunchedEffect(Unit) { if (view == null) onRefresh() }
    StoryPager(
        pages = remember(view, today, followed) { view?.pages(today, view.storyHues(followed)) },
        waiting = if (failed) CompanyStoryCopy.LOAD_FAILED else CompanyStoryCopy.LOADING,
        padding = padding,
        startAt = startAt ?: view?.firstPage(seen) ?: 0,
        onClose = onClose,
        onShown = { page -> if (page.kind == StoryKind.Company) onSeen(page.key) },
        onOpenCompany = onOpenCompany,
    )
}
