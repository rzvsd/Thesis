package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.dashedBorder
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.shell.exceptTop
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.theme.TodaySize
import com.thesis.mobile.ui.today.CalendarBox
import com.thesis.mobile.ui.today.CalendarRange
import com.thesis.mobile.ui.today.TodayPage
import java.time.LocalDate

/* The full calendar: weekdays going down, one lane each for companies, the economy and the world. Tap a box. */

private const val LANES = 3
private const val WEEK = 5

@Composable
fun TodayCalendarScreen(
    view: TodayView?,
    failed: Boolean,
    reminders: Set<String>,
    padding: PaddingValues,
    onRefresh: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenName: (String) -> Unit,
) {
    val page = rememberTodayPage(view)
    var picked by rememberSaveable { mutableIntStateOf(0) }
    val (open, setOpen) = rememberOpenDate()
    // Restored on its own (the app was closed here): nothing has asked for the page yet.
    LaunchedEffect(Unit) { if (view == null) onRefresh() }
    Column(
        Modifier
            .fillMaxSize()
            .padding(padding.exceptTop())
            .verticalScroll(rememberScrollState())
            .padding(top = padding.calculateTopPadding() + ThesisSpace.s, bottom = ThesisSpace.xxl)
            .padding(horizontal = ThesisSpace.l),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
    ) {
        if (page != null) {
            CalendarBody(page, view?.calendarUntil, picked, { picked = it }, setOpen)
        } else if (failed) {
            ErrorState(TodayPageCopy.LOAD_FAILED, cause = TodayPageCopy.LOAD_FAILED_HOW, onRetry = onRefresh)
        }
    }
    if (page != null) TodayDateSheet(page, open, reminders, setOpen, onSetReminder, onOpenName)
}

@Composable
private fun CalendarBody(page: TodayPage, until: LocalDate?, picked: Int, onPick: (Int) -> Unit, onOpen: (OpenDate) -> Unit) {
    val ranges = page.ranges()
    val range = ranges[picked.coerceIn(ranges.indices)]
    WeekPicker(ranges, picked, onPick)
    Column {
        LaneNames()
        CalendarGrid(page, range) { box -> onOpen(OpenDate(box.event.id, maxOf(range.days[box.row], page.today))) }
        ThesisDivider()
    }
    Text(
        TodayPageCopy.calendarNote(until?.let { "${TodayPageCopy.dayMonth(it)} ${it.year}" }),
        style = ThesisType.bodySmall,
        color = LocalThesisPalette.current.ink2,
    )
}

/** Whole labels ("21 Dec to 1 Jan") in the switch; where larger text cuts them their first days, and when those are cut too, chips. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WeekPicker(ranges: List<CalendarRange>, picked: Int, onPick: (Int) -> Unit) = BoxWithConstraints(Modifier.fillMaxWidth()) {
    val whole = ranges.map { it.label }
    val short = ranges.map { it.shortLabel }
    when {
        LocalDensity.current.fontScale <= 1f || segmentLabelsFit(whole, maxWidth) -> SegmentedControl(whole, picked, onPick)
        segmentLabelsFit(short, maxWidth) -> SegmentedControl(short, picked, onPick)
        else -> FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            whole.forEachIndexed { i, label -> ThesisChip(label, selected = i == picked, onClick = { onPick(i) }) }
        }
    }
}

@Composable
private fun LaneNames() = BoxWithConstraints(Modifier.fillMaxWidth()) {
    val p = LocalThesisPalette.current
    val style = ThesisType.capped(ThesisType.label)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val room = with(density) { ((maxWidth - TodaySize.dayColumn) / LANES - TodaySize.laneGap).toPx() }
    // On a narrow phone with large text the longest name is a little wider than its column: all three get smaller together.
    val fit = room / measurer.measure(TodayPageCopy.LANE_COMPANIES, style, maxLines = 1, softWrap = false).size.width
    val scale = minOf(density.fontScale, ThesisType.MAX_DISPLAY_SCALE) * if (fit < 1f) fit * 0.98f else 1f
    CompositionLocalProvider(LocalDensity provides Density(density.density, scale)) {
        Row(Modifier.fillMaxWidth().padding(bottom = ThesisSpace.xs), horizontalArrangement = Arrangement.spacedBy(TodaySize.laneGap)) {
            Box(Modifier.width(TodaySize.dayColumn))
            listOf(
                TodayPageCopy.LANE_COMPANIES to TodayColors.companies,
                TodayPageCopy.LANE_ECONOMY to TodayColors.economy,
                TodayPageCopy.LANE_WORLD to TodayColors.world,
            ).forEach { (name, lane) ->
                Text(name, Modifier.weight(1f), style = ThesisType.capped(ThesisType.label), color = lane.text(p), maxLines = 1)
            }
        }
    }
}

/**
 * Ten day rows and the weekend between them. A row is as tall as its fullest lane; an event over several days covers
 * its rows. The children come in this order: the day rows, the weekend, the boxes.
 */
@Composable
private fun CalendarGrid(page: TodayPage, range: CalendarRange, onPick: (CalendarBox) -> Unit) {
    val boxes = range.boxes
    Layout(
        content = {
            range.days.forEach { DayRow(it, page.today) }
            WeekendRow()
            boxes.forEach { box -> CalendarBoxView(page, box) { onPick(box) } }
        },
    ) { measurables, constraints ->
        val width = constraints.maxWidth
        val gap = TodaySize.laneGap.roundToPx()
        val dayColumn = TodaySize.dayColumn.roundToPx()
        val laneWidth = ((width - dayColumn - LANES * gap) / LANES).coerceAtLeast(0)
        val days = range.days.size
        val weekend = measurables[days].measure(Constraints.fixedWidth(width))
        val boxMeasurables = measurables.drop(days + 1)
        val wanted = boxMeasurables.map { it.minIntrinsicHeight(laneWidth) }

        val heights = IntArray(days) { TodaySize.dayMin.roundToPx() }
        val cells = boxes.indices.filter { boxes[it].span == 1 }.groupBy { boxes[it].lane to boxes[it].row }
        cells.forEach { (cell, inCell) -> heights[cell.second] = maxOf(heights[cell.second], inCell.sumOf { wanted[it] }) }
        fun covered(box: CalendarBox): Int {
            val last = box.row + box.span - 1
            return (box.row..last).sumOf { heights[it] } + if (box.row < WEEK && last >= WEEK) weekend.height else 0
        }
        boxes.forEachIndexed { i, box ->
            if (box.span > 1) heights[box.row + box.span - 1] += (wanted[i] - covered(box)).coerceAtLeast(0)
        }
        val tops = IntArray(days)
        var y = 0
        for (i in 0 until days) {
            if (i == WEEK) y += weekend.height
            tops[i] = y
            y += heights[i]
        }

        val rows = List(days) { measurables[it].measure(Constraints.fixed(width, heights[it])) }
        val boxTops = IntArray(boxes.size)
        val placed = boxes.mapIndexed { i, box ->
            val cell = cells[box.lane to box.row]?.takeIf { box.span == 1 }
            val height = if (cell == null) {
                boxTops[i] = tops[box.row]
                covered(box)
            } else {
                val spare = (heights[box.row] - cell.sumOf { wanted[it] }) / cell.size
                val before = cell.takeWhile { it != i }
                boxTops[i] = tops[box.row] + before.sumOf { wanted[it] + spare }
                wanted[i] + spare
            }
            boxMeasurables[i].measure(Constraints.fixed(laneWidth, height))
        }
        layout(width, y) {
            rows.forEachIndexed { i, row -> row.place(0, tops[i]) }
            weekend.place(0, tops[WEEK] - weekend.height)
            placed.forEachIndexed { i, box -> box.place(dayColumn + gap + boxes[i].lane * (laneWidth + gap), boxTops[i]) }
        }
    }
}

@Composable
private fun DayRow(day: LocalDate, today: LocalDate) {
    val p = LocalThesisPalette.current
    val isToday = day == today
    val ink = if (isToday) p.ink else if (day < today) p.muted else p.ink2
    Box(Modifier.fillMaxWidth().then(if (isToday) Modifier.background(p.surface2) else Modifier)) {
        ThesisDivider()
        Column(
            Modifier
                .width(TodaySize.dayColumn)
                .padding(top = TodaySize.boxSide)
                .semantics(mergeDescendants = true) {
                    contentDescription = if (isToday) "${TodayPageCopy.TODAY}, ${TodayPageCopy.longDay(day)}" else TodayPageCopy.longDay(day)
                },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                if (isToday) TodayPageCopy.TODAY else TodayPageCopy.weekday(day),
                style = ThesisType.capped(ThesisType.caption), color = ink, softWrap = false,
            )
            Text(day.dayOfMonth.toString(), style = ThesisType.capped(ThesisType.subhead), color = ink, maxLines = 1)
        }
    }
}

@Composable
private fun WeekendRow() {
    val p = LocalThesisPalette.current
    Box(Modifier.fillMaxWidth()) {
        ThesisDivider()
        Text(
            TodayPageCopy.WEEKEND,
            Modifier.align(Alignment.Center).padding(vertical = TodaySize.boxGap),
            style = ThesisType.capped(ThesisType.caption),
            color = p.muted,
        )
    }
}

@Composable
private fun CalendarBoxView(page: TodayPage, box: CalendarBox, onClick: () -> Unit) {
    val p = LocalThesisPalette.current
    val event = box.event
    val lane = laneOf(event.kind)
    val ink = if (event.confirmed) lane.box(p).ink else lane.text(p)
    Box(
        Modifier
            .padding(vertical = TodaySize.boxGap)
            .clip(TodaySize.box)
            .then(if (event.confirmed) Modifier.background(lane.box(p).fill) else Modifier.dashedBorder(ink, TodaySize.boxRadius))
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "${event.title}, ${page.whenLong(event)}" }
            .padding(horizontal = TodaySize.boxSide, vertical = TodaySize.boxGap),
    ) {
        Column {
            val style = ThesisType.capped(ThesisType.caption)
            Text(event.short, style = style.copy(fontWeight = FontWeight.SemiBold), color = ink)
            page.whenShort(event)?.let { Text(it, style = style, color = ink) }
        }
    }
}
