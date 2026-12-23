package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.today.TodayPage
import java.time.LocalDate

/** Where the landscape stands, so the rest of the page can send it to a day. */
@Stable
internal class TodayLandState {
    /** Travels to [day] (the busiest days, further down the page). */
    fun travelTo(day: LocalDate) {}
}

@Composable
internal fun rememberTodayLandState(): TodayLandState = remember { TodayLandState() }

/** The landscape of dates and the text of the day under the bead. */
@Composable
internal fun TodayLandscape(
    page: TodayPage,
    state: TodayLandState,
    reminders: Set<String>,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
    modifier: Modifier = Modifier,
) {}
