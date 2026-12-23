package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.todayPage
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.TodayLandscape
import com.thesis.mobile.ui.screens.rememberTodayLandState
import com.thesis.mobile.ui.today.TodayLand
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import org.junit.Test

/** The landscape of dates and its text, at rest and mid-way. Run: -Pscreens.only='^land-' */
class TodayLandRenders {

    private val narrow = PhoneSpec.NARROW_WIDTH_DP
    private val jpmorgan = LocalDate.of(2027, 1, 14)
    private val microsoft = LocalDate.of(2027, 1, 27)
    private val christmas = LocalDate.of(2026, 12, 25)

    @Test fun morning() { land("morning") }
    @Test fun afternoon() { land("afternoon", clock = at("2026-12-23T15:30:00Z")) }
    @Test fun night() { land("night", clock = at("2026-12-23T21:20:00Z")) }
    @Test fun jpmorgan() { land("jpmorgan", day = jpmorgan, reminders = setOf("results:JPM")) }
    @Test fun microsoftAndFed() { land("microsoft", day = microsoft) }
    @Test fun closedMarket() { land("closed", day = christmas) }
    @Test fun davos() { land("davos", day = LocalDate.of(2027, 1, 18)) }
    @Test fun lastDay() { land("last", day = LocalDate.of(2027, 2, 5)) }
    @Test fun betweenDays() { land("drag", between = 23.6f) }
    @Test fun pulledPastToday() { land("pull", between = -1.4f) }
    @Test fun noCompanies() { land("no-companies", TodayPageFixtures.noCompanies) }
    @Test fun resultsDay() { land("results", TodayPageFixtures.results, clock = TodayPageFixtures.resultsClock) }
    @Test fun nothingToday() { land("nothing-today", clock = at("2026-12-27T07:36:00Z")) }
    @Test fun crowded() { land("crowded", TodayPageFixtures.many, day = microsoft) }

    @Test fun narrowPhone() { land("360", day = jpmorgan, widthDp = narrow, heightDp = 740) }
    @Test fun narrow13() { land("360-1_3x", day = microsoft, widthDp = narrow, heightDp = 740, fontScale = 1.3f) }
    @Test fun narrow20() { land("360-2_0x", day = microsoft, widthDp = narrow, heightDp = 740, fontScale = 2f) }
    @Test fun wide() { land("700", day = jpmorgan, widthDp = 700, heightDp = 900) }
    @Test fun reducedMotion() { land("reduced", day = jpmorgan, reducedMotion = true, settleMs = 100) }

    @Test fun rising300() { land("rise-300", settleMs = 300, frameMs = 20) }
    @Test fun rising700() { land("rise-700", settleMs = 700, frameMs = 20) }

    private fun at(instant: String): Clock = Clock.fixed(Instant.parse(instant), TodayPageFixtures.zone)

    private fun land(
        name: String,
        view: TodayView = TodayPageFixtures.view,
        clock: Clock = TodayPageFixtures.clock,
        day: LocalDate? = null,
        between: Float? = null,
        reminders: Set<String> = emptySet(),
        widthDp: Int = PhoneSpec.WIDTH_DP,
        heightDp: Int = PhoneSpec.HEIGHT_DP,
        fontScale: Float = 1f,
        reducedMotion: Boolean = false,
        settleMs: Long = 4_000,
        frameMs: Long = 50,
    ) {
        renderScreen(
            "land-$name", widthDp, heightDp, settleMs = settleMs, frameMs = frameMs, fontScale = fontScale, reducedMotion = reducedMotion,
        ) { TodayPageLocals(clock) { Land(view, clock, day, between, reminders) } }
    }

    @Composable
    private fun Land(view: TodayView, clock: Clock, day: LocalDate?, between: Float?, start: Set<String>) {
        val page = remember { todayPage(view, clock = clock) }
        val fmt = LocalFmt.current
        val state = rememberTodayLandState()
        var reminders by remember { mutableStateOf(start) }
        LaunchedEffect(Unit) {
            day?.let(state::travelTo)
            // A finger that holds the land still between two days.
            between?.let {
                repeat(3) { withFrameNanos { } }
                state.drag(it, TodayLand(page, fmt))
            }
        }
        Box(Modifier.padding(top = 24.dp)) {
            TodayLandscape(page, state, reminders, { r, on -> reminders = if (on) reminders + r.id else reminders - r.id }, {})
        }
    }
}
