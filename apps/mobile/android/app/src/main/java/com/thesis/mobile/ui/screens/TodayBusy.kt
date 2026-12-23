package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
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
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayPageTokens
import com.thesis.mobile.ui.today.BusyWeek
import com.thesis.mobile.ui.today.DayTile
import com.thesis.mobile.ui.today.TodayLand
import com.thesis.mobile.ui.today.namesOn
import com.thesis.mobile.ui.today.weightOf
import kotlinx.coroutines.launch

/**
 * The busiest of the coming weeks: a sentence, and five days as engraved bars, each as tall as its day is full. The bars
 * are one button: [onShow] brings that week up in the landscape.
 */
@Composable
internal fun BusyDays(week: BusyWeek, onShow: () -> Unit, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    Column(modifier) {
        Text(week.title, Modifier.semantics { heading() }, style = ThesisType.capped(TodayPageTokens.section), color = p.ink)
        if (week.names.isNotEmpty()) {
            Text(TodayPageCopy.sentence(week.names), Modifier.padding(top = ThesisSpace.s), style = TodayPageTokens.sentence, color = p.ink2)
        }
        val source = remember { MutableInteractionSource() }
        BoxWithConstraints(
            Modifier
                .padding(top = ThesisSpace.l)
                .fillMaxWidth()
                .thesisPress(source, scale = true)
                .clickable(source, indication = null, role = Role.Button, onClick = onShow)
                .clearAndSetSemantics { contentDescription = TodayPageCopy.SHOW_DAYS },
        ) {
            val column = (maxWidth - TodayPageTokens.dayGap * 4) / 5
            val style = ThesisType.bodySmall
            val measurer = rememberTextMeasurer()
            val density = LocalDensity.current
            // A name may reach into the gap beside its column, but never into the next name; the sentence has them all.
            val room = column + TodayPageTokens.dayGap
            val isNamed = remember(week, room, density) {
                week.days.flatMap(::namesOn).flatMap { it.second.split(' ') }
                    .all { measurer.measure(it, style, softWrap = false).size.width <= with(density) { room.toPx() } }
            }
            val grown = rememberGrowth(week.days.size)
            Row(
                Modifier.fillMaxWidth().onGloballyPositioned { at ->
                    if (at.positionInRoot().y < at.findRootCoordinates().size.height * TodayPageTokens.IN_SIGHT) grown.inSight = true
                },
                horizontalArrangement = Arrangement.spacedBy(TodayPageTokens.dayGap),
                verticalAlignment = Alignment.Bottom,
            ) {
                week.days.forEachIndexed { i, day ->
                    Day(day, week.share(day), if (isNamed) namesOn(day).map { it.second } else emptyList(), room, { grown.of(i) }, Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun Day(day: DayTile, share: Float, names: List<String>, room: Dp, grown: () -> Float, modifier: Modifier) {
    val p = LocalThesisPalette.current
    val t = TodayPageTokens
    val isBusy = day.events.isNotEmpty()
    val lanes = LandLook.of(p).lanes
    // From the ground up as in the landscape: your companies in front, then the economy, then the world.
    val inks = remember(day, lanes, p) {
        if (!isBusy) listOf(BarInk(p.line2, 1f))
        else day.events.groupBy { TodayLand.laneIndex(it.kind) }.toSortedMap(reverseOrder())
            .map { (lane, events) -> BarInk(lanes[lane], events.map(::weightOf).sum()) }
    }
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        names.forEach {
            Text(
                it, Modifier.wrapContentWidth(unbounded = true).widthIn(max = room), style = ThesisType.bodySmall, color = p.ink2,
                textAlign = TextAlign.Center,
            )
        }
        Spacer(
            Modifier
                .padding(top = ThesisSpace.xs)
                .fillMaxWidth()
                .height(t.barLow + (t.barHigh - t.barLow) * share)
                .engravedBar(inks, grown),
        )
        Text(
            TodayPageCopy.weekday(day.day), Modifier.padding(top = ThesisSpace.s),
            style = ThesisType.bodySmall, color = if (isBusy) p.ink else p.muted,
        )
        Text(day.day.dayOfMonth.toString(), style = ThesisType.capped(t.dayNumber), color = if (isBusy) p.ink else p.muted)
    }
}

/** One ink of a bar, and how much of the bar it takes against the others. */
private data class BarInk(val color: Color, val weight: Float)

/** A bar of fine cuts under a firm edge, in its [inks] from the ground up; [grown] 0 to 1 lifts it out of the ground. */
private fun Modifier.engravedBar(inks: List<BarInk>, grown: () -> Float): Modifier = drawWithCache {
    val t = TodayPageTokens
    val corner = CornerRadius(t.barCorner.toPx())
    val outline = Path().apply { addRoundRect(RoundRect(Rect(Offset.Zero, size), topLeft = corner, topRight = corner)) }
    val step = t.cutStep.toPx()
    val cut = t.cut.toPx()
    val edge = Size(size.width, t.barTop.toPx())
    val cuts = List((size.height / step).toInt() + 1) { size.height - cut - it * step }
    val all = inks.map { it.weight }.sum()
    val inkOf = cuts.map { y ->
        var share = (1f - y / size.height) * all
        inks.firstOrNull { ink -> (share <= ink.weight).also { share -= ink.weight } }?.color ?: inks.last().color
    }
    onDrawBehind {
        val top = size.height * (1f - grown())
        clipPath(outline) {
            // The cuts stand still, counted from the ground, while the edge passes over them.
            cuts.forEachIndexed { i, y -> if (y > top) drawRect(inkOf[i], Offset(0f, y), Size(size.width, cut)) }
        }
        translate(top = top) { clipPath(outline) { drawRect(inks.last().color, size = edge) } }
    }
}

private class Growth(private val bars: List<Animatable<Float, *>>, inSight: Boolean) {
    var inSight by mutableStateOf(inSight)
    fun of(i: Int): Float = bars[i].value
}

/** The bars grow one after the other, once, when they are well in sight. */
@Composable
private fun rememberGrowth(bars: Int): Growth {
    val reduced = LocalReducedMotion.current
    var isDone by rememberSaveable { mutableStateOf(false) }
    val clocks = remember(bars) { List(bars) { Animatable(if (reduced || isDone) 1f else 0f) } }
    val growth = remember(clocks) { Growth(clocks, isDone) }
    LaunchedEffect(growth, growth.inSight, reduced) {
        if (reduced) {
            clocks.forEach { it.snapTo(1f) }
        } else if (growth.inSight) {
            isDone = true
            clocks.forEachIndexed { i, clock ->
                launch {
                    TodayPageTokens.barWait(i)
                    clock.animateTo(1f, ThesisMotion.handOpen())
                }
            }
        }
    }
    return growth
}
