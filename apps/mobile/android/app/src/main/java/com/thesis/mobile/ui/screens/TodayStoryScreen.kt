package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.story

/** Today in one minute: up to five pages. What they say is worked out in ui/today/TodayStory.kt. */
@Composable
fun TodayStoryScreen(
    view: TodayView?,
    failed: Boolean,
    reminders: Set<String>,
    padding: PaddingValues,
    onRefresh: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onClose: () -> Unit,
    startAt: Int = 0,
    memory: TodayMemory = TodayMemory(),
) {
    val page = rememberTodayPage(view, memory)
    LaunchedEffect(Unit) { if (view == null) onRefresh() }
    StoryPager(
        pages = remember(page, reminders) { page?.story(reminders) },
        waiting = if (failed) "${TodayPageCopy.LOAD_FAILED} ${TodayPageCopy.LOAD_FAILED_HOW}" else TodayPageCopy.LOADING,
        padding = padding,
        startAt = startAt,
        onClose = onClose,
        reminders = reminders,
        onSetReminder = onSetReminder,
    )
}
