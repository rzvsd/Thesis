package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.copy.TodayLandCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LandGlyphs
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.LandMotion
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.today.LandText
import com.thesis.mobile.ui.today.TodayLand
import kotlinx.coroutines.launch

/** The words under the land: which day it is, what happens, and what can be done about it. */
@Composable
internal fun LandReadout(
    land: TodayLand,
    state: TodayLandState,
    reduced: Boolean,
    reminders: Set<String>,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
    onStep: (Int) -> Unit,
) {
    val p = LocalThesisPalette.current
    // A day that has just left the data has no words of its own any more.
    val day = land.nearest(state.told.toFloat())
    var pick by rememberSaveable(day, land.today.toEpochDay()) { mutableIntStateOf(0) }
    val words = remember(land, day, pick) { land.text(day, pick) }
    val fade = wordFade(day to pick, state.flying, reduced)

    BoxWithConstraints(Modifier.widthIn(max = ThesisSpace.contentMaxWidth).fillMaxWidth()) {
        val measurer = rememberTextMeasurer()
        val gutter = ThesisSpace.xl
        val density = LocalDensity.current
        val width = with(density) { constraints.maxWidth - (gutter * 2).roundToPx() }
        val fit = remember(measurer, density, width) { Fitting(measurer, width) }
        val arrows = with(density) { (ThesisSpace.touchMin * 2 - ThesisSpace.m).roundToPx() }

        Column {
            Text(TodayLandCopy.CAPTION, Modifier.padding(horizontal = gutter), style = ThesisType.caption, color = p.muted)
            Row(
                Modifier.fillMaxWidth().padding(start = gutter, end = gutter - ThesisSpace.m, top = ThesisSpace.s),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f).then(fade)) {
                    Text(words.kind, style = ThesisType.button, color = words.lane?.let { LandLook.of(p).lanes[it] } ?: p.ink2)
                    Text(fit.first(words.times, ThesisType.bodySmall, taken = arrows), style = ThesisType.bodySmall, color = p.ink2)
                }
                Arrow(LandGlyphs.previous, TodayLandCopy.PREVIOUS, enabled = state.goal > land.stops.first()) { onStep(-1) }
                Arrow(LandGlyphs.next, TodayLandCopy.NEXT, enabled = state.goal < land.stops.last()) { onStep(1) }
            }
            // With nothing to press under it the text takes that room too: the page below never moves from day to day.
            val hasActions = words.reminder != null || words.also.isNotEmpty()
            Story(words, fit, fade, more = if (hasActions) 0.dp else ThesisSpace.touchMin) { words.event?.let { onOpenDate(OpenDate(it.id, land.scene.date(day))) } }
            if (hasActions) Actions(words, fit, fade, reduced, reminders, onSetReminder) { pick++ }
        }
    }
}

/**
 * New words come up from a third of their strength; while the land flies they are dim and stay as they are. [words] names
 * the words on screen, so that new ones never show at full strength for a frame before they fade in.
 */
@Composable
private fun wordFade(words: Any, flying: Boolean, reduced: Boolean): Modifier {
    if (reduced) return Modifier
    val strength = remember { Animatable(1f) }
    var faded by remember { mutableStateOf(words) }
    LaunchedEffect(words, flying) {
        if (flying) {
            strength.animateTo(LandMotion.TEXT_DIM, ThesisMotion.quick())
        } else if (faded != words || strength.value < 1f) {
            strength.snapTo(LandMotion.TEXT_FROM)
            faded = words
            strength.animateTo(1f, ThesisMotion.bar())
        }
    }
    return Modifier.graphicsLayer { alpha = if (faded == words) strength.value else LandMotion.TEXT_FROM }
}

@Composable
private fun Arrow(icon: ImageVector, name: String, enabled: Boolean, onClick: () -> Unit) {
    ThesisIconButton(icon, name, onClick, Modifier.alpha(if (enabled) 1f else DISABLED), enabled, tint = LocalThesisPalette.current.ink)
}

/**
 * The title and two lines of what it means, or as many as fit when it has [more] room; the whole of it opens the date
 * when there is more to read.
 */
@Composable
private fun Story(words: LandText, fit: Fitting, fade: Modifier, more: Dp, onOpen: () -> Unit) {
    val p = LocalThesisPalette.current
    val density = LocalDensity.current
    val title = ThesisType.capped(ThesisType.headline)
    val style = ThesisType.body
    val line = with(density) { style.lineHeight.toDp() }
    val lines = (if (density.fontScale > ThesisType.MAX_DISPLAY_SCALE) LINES_LARGE else LINES) + (more / line).toInt()
    val (text, opens) = remember(words, fit, lines) {
        fit.cut(words.text, words.hasMore, style, lines, SpanStyle(color = p.accent, fontWeight = FontWeight.Medium))
    }
    val source = remember { MutableInteractionSource() }
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (opens) Modifier.clickable(source, indication = null, onClickLabel = TodayLandCopy.READ_MORE, role = Role.Button, onClick = onOpen) else Modifier)
            .thesisPress(source, enabled = opens)
            .padding(horizontal = ThesisSpace.xl)
            .padding(top = ThesisSpace.xs)
            .then(fade),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxs),
    ) {
        Text(fit.first(words.titles, title), Modifier.semantics { heading() }, style = title, color = p.ink)
        // The room of all its lines, also when it needs fewer: the page below must not move from day to day.
        Text(text, Modifier.heightIn(min = line * LINES + more), style = style, color = p.ink2)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Actions(
    words: LandText,
    fit: Fitting,
    fade: Modifier,
    reduced: Boolean,
    reminders: Set<String>,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onAlso: () -> Unit,
) {
    val p = LocalThesisPalette.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val swing = remember { Animatable(0f) }
    val density = LocalDensity.current
    FlowRow(
        Modifier.fillMaxWidth().padding(horizontal = ThesisSpace.xl).heightIn(min = ThesisSpace.touchMin).then(fade),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.xl),
    ) {
        words.reminder?.let { reminder ->
            val set = reminder.id in reminders
            val source = remember { MutableInteractionSource() }
            Row(
                Modifier
                    .clickable(source, indication = null, role = Role.Button) {
                        onSetReminder(reminder, !set)
                        haptics.toggle(!set)
                        if (!set && !reduced) scope.launch { swing.animateTo(0f, LandMotion.swing) }
                    }
                    .semantics { toggleableState = if (set) ToggleableState.On else ToggleableState.Off }
                    .heightIn(min = ThesisSpace.touchMin)
                    .thesisPress(source, shape = ThesisShape.badge),
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    if (set) LandGlyphs.bellSet else LandGlyphs.bell, contentDescription = null, tint = p.accent,
                    modifier = Modifier.size(LandSize.bell).graphicsLayer {
                        rotationZ = swing.value
                        transformOrigin = TransformOrigin(0.5f, 0f)
                    },
                )
                Text(if (set) TodayPageCopy.REMINDED else TodayPageCopy.REMIND, style = ThesisType.button, color = p.accent)
            }
        }
        if (words.also.isNotEmpty()) {
            val bell = if (words.reminder == null) 0 else with(density) { (LandSize.bell + ThesisSpace.s + ThesisSpace.xl).roundToPx() } + fit.width(TodayPageCopy.REMINDED, ThesisType.button)
            TextAction(fit.first(words.also, ThesisType.button, taken = bell), onAlso, style = ThesisType.button)
        }
    }
}

private const val DISABLED = 0.4f
private const val LINES = 2
/** At large type two lines say too little. */
private const val LINES_LARGE = 4

/** Chooses words that fit in [width] px, so that a long name does not push the page around. */
private class Fitting(private val measurer: TextMeasurer, private val width: Int) {

    fun width(text: String, style: TextStyle): Int = measurer.measure(text, style, maxLines = 1, softWrap = false).size.width

    /** The first of [options] that fits on one line beside the [taken] px; the shortest one when none does. */
    fun first(options: List<String>, style: TextStyle, taken: Int = 0): String =
        options.firstOrNull { width(it, style) <= width - taken } ?: options.last()

    /** [text] on at most [lines] lines, ending in "More" when words are left out or [hasMore] says there is more to see. */
    fun cut(text: String, hasMore: Boolean, style: TextStyle, lines: Int, more: SpanStyle): Pair<AnnotatedString, Boolean> {
        val room = Constraints(maxWidth = width)
        fun ending(body: String) = buildAnnotatedString {
            append(body)
            append("  ")
            withStyle(more) { append(TodayLandCopy.MORE) }
        }
        val all = measurer.measure(text, style, constraints = room)
        if (all.lineCount <= lines && !hasMore) return AnnotatedString(text) to false
        if (measurer.measure(ending(text), style, constraints = room).lineCount <= lines) return ending(text) to true
        val line = lines - 1
        val tail = measurer.measure(ending("…"), style, maxLines = 1, softWrap = false).size.width
        val end = all.getOffsetForPosition(Offset((width - tail).toFloat(), (all.getLineTop(line) + all.getLineBottom(line)) / 2f))
        val words = text.take(end).substringBeforeLast(' ').trimEnd(' ', ',', '.', ':', ';')
        return ending("$words…") to true
    }
}
