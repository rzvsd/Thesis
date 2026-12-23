package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.model.TodayFigures
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.components.dashedBorder
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.theme.TodayLane
import com.thesis.mobile.ui.theme.TodaySize
import com.thesis.mobile.ui.today.LocalTodayClock
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.TodayPage
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/* What the Today page, its calendar and its story share: the page model, the sheet of a date, the reminder button. */

private const val MINUTE_MS = 60_000L

/** [view] read at the current minute, so "today" and "later today" stay true while the page is open. */
@Composable
internal fun rememberTodayPage(view: TodayView?, memory: TodayMemory = TodayMemory()): TodayPage? {
    val clock = LocalTodayClock.current
    val fmt = LocalFmt.current
    var now by remember(clock) { mutableStateOf(clock.instant()) }
    LaunchedEffect(clock, view) {
        now = clock.instant()
        while (true) {
            // Off the composition's dispatcher: a UI test's idle check would otherwise never go idle.
            val wait = MINUTE_MS - now.toEpochMilli().mod(MINUTE_MS)
            withContext(Dispatchers.Default) { delay(wait) }
            now = clock.instant()
        }
    }
    return remember(view, memory, now, clock, fmt) { view?.let { TodayPage(it, now, clock.zone, fmt, memory) } }
}

internal fun laneOf(kind: TodayEventKind): TodayLane = when (kind) {
    TodayEventKind.Company -> TodayColors.companies
    TodayEventKind.Economy -> TodayColors.economy
    TodayEventKind.World -> TodayColors.world
    TodayEventKind.Market -> TodayColors.market
}

/** Which date the sheet shows: a day with its events, opened at one of them. */
internal data class OpenDate(val eventId: String, val day: LocalDate?)

/** The open date of a screen, kept over a rotation. */
@Composable
internal fun rememberOpenDate(): Pair<OpenDate?, (OpenDate?) -> Unit> {
    var id by rememberSaveable { mutableStateOf<String?>(null) }
    var day by rememberSaveable { mutableStateOf<String?>(null) }
    val open = id?.let { OpenDate(it, day?.let(LocalDate::parse)) }
    return open to { next ->
        id = next?.eventId
        day = next?.day?.toString()
    }
}

/** The sheet of one date. Nothing when the date has left the data (a refresh while it was open). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TodayDateSheet(
    page: TodayPage,
    open: OpenDate?,
    reminders: Set<String>,
    onOpen: (OpenDate?) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenName: (String) -> Unit,
) {
    val event = page.event(open?.eventId) ?: return
    ThesisSheet(onDismissRequest = { onOpen(null) }) {
        TodayDateDetail(
            page = page,
            event = event,
            others = open?.day?.let(page::on).orEmpty().filter { it.id != event.id },
            reminders = reminders,
            onOpenOther = { onOpen(OpenDate(it.id, open?.day)) },
            onSetReminder = onSetReminder,
            onOpenName = {
                onOpen(null)
                onOpenName(it)
            },
        )
    }
}

@Composable
internal fun ColumnScope.TodayDateDetail(
    page: TodayPage,
    event: TodayEventView,
    others: List<TodayEventView>,
    reminders: Set<String>,
    onOpenOther: (TodayEventView) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenName: (String) -> Unit,
) {
    val p = LocalThesisPalette.current
    val lane = laneOf(event.kind)
    Column(
        Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
            Text(page.whenLong(event), style = ThesisType.button, color = lane.text(p))
            Text(event.title, Modifier.semantics { heading() }, style = ThesisType.capped(ThesisType.title), color = p.ink)
        }
        Text(event.text, style = ThesisType.story, color = p.ink)
        event.figures?.let {
            ThesisDivider()
            FigureColumns(it, bar = lane.text(p), label = p.ink2, value = p.ink)
        }
        event.points?.let { points ->
            ThesisDivider()
            Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                Text(points.title, style = ThesisType.rowTitle, color = p.ink)
                points.items.forEach { Text("•  $it", style = ThesisType.body, color = p.ink2) }
            }
        }
        val reminder = page.reminder(event)
        if (reminder != null || event.ticker != null) {
            Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                if (reminder != null) {
                    val set = reminder.id in reminders
                    PillButton(
                        text = if (set) TodayPageCopy.REMINDED else TodayPageCopy.REMIND,
                        fill = if (set) Color.Transparent else p.ink,
                        ink = if (set) p.ink else p.bg,
                        border = p.ink,
                        checked = set,
                        modifier = Modifier.fillMaxWidth(),
                    ) { onSetReminder(reminder, !set) }
                    Text(
                        TodayPageCopy.reminderHow(TodayPageCopy.longDay(reminder.day)),
                        style = ThesisType.caption,
                        color = p.muted,
                    )
                }
                event.ticker?.let { ticker ->
                    PillButton(TodayPageCopy.open(event.title.removeSuffix(" results")), Color.Transparent, p.ink, p.line2, Modifier.fillMaxWidth()) {
                        onOpenName(ticker)
                    }
                }
            }
        }
        if (others.isNotEmpty()) {
            ThesisDivider()
            Column {
                Text(TodayPageCopy.ALSO, style = ThesisType.rowTitle, color = p.ink)
                others.forEach { other ->
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clickable(role = Role.Button) { onOpenOther(other) }
                            .heightIn(min = ThesisSpace.rowMinComfortable)
                            .padding(vertical = ThesisSpace.s),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(other.title, style = ThesisType.cardTitle, color = p.ink)
                        Text(page.whenLong(other), style = ThesisType.bodySmall, color = laneOf(other.kind).text(p))
                    }
                }
            }
        }
    }
}

/** Columns side by side whose heights follow their values: "4.00%" before, "4.25%" after. A guess is an outline. */
@Composable
internal fun FigureColumns(figures: TodayFigures, bar: Color, label: Color, value: Color, tall: Boolean = false) {
    // The columns start below the smallest value: from zero, 4.00% and 4.25% would look the same.
    val max = figures.rows.maxOf { it.value }
    val min = figures.rows.minOf { it.value }
    val top = if (tall) TodaySize.columnTall else TodaySize.column
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        Text(figures.title, style = ThesisType.rowTitle, color = value)
        Row(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s), verticalAlignment = Alignment.Bottom) {
            figures.rows.forEach { row ->
                val share = if (max > min) ((row.value - min) / (max - min)).toFloat() else 1f
                Column(
                    Modifier.weight(1f).semantics(mergeDescendants = true) {},
                    verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs),
                ) {
                    Text(row.shown, style = ThesisType.capped(ThesisType.kpiValue), color = value)
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(top * (LOWEST_COLUMN + (1f - LOWEST_COLUMN) * share))
                            .then(if (row.guess) Modifier.dashedBorder(bar, TodaySize.columnRadius) else Modifier.clip(TodaySize.columnShape).background(bar))
                    )
                }
            }
        }
        // In a row of their own, so a label of two lines does not lift its column off the ground.
        Row(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            figures.rows.forEach { Text(it.label, Modifier.weight(1f), style = ThesisType.bodySmall, color = label) }
        }
    }
}

private const val LOWEST_COLUMN = 0.6f

/** The page's rounded button in its own colours (the kit's buttons follow the theme; these sit on coloured cards). */
@Composable
internal fun PillButton(
    text: String,
    fill: Color,
    ink: Color,
    border: Color,
    modifier: Modifier = Modifier,
    checked: Boolean? = null,
    onClick: () -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    Box(
        modifier
            .thesisPress(source, scale = true, shape = ThesisShape.pill)
            .clip(ThesisShape.pill)
            .background(fill)
            .border(ThesisSpace.border, border, ThesisShape.pill)
            .clickable(source, indication = null, role = Role.Button, onClick = onClick)
            .then(if (checked != null) Modifier.semantics { toggleableState = if (checked) ToggleableState.On else ToggleableState.Off } else Modifier)
            .heightIn(min = ThesisSpace.touchMin)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = ThesisType.rowTitle.copy(fontWeight = FontWeight.SemiBold), color = ink, textAlign = TextAlign.Center)
    }
}
