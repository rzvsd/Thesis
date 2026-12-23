package com.thesis.mobile.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CardState
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.GuessCard
import com.thesis.mobile.ui.today.SalesBar
import com.thesis.mobile.ui.today.TodayGuess

/*
 * The opened part of a company card: how its sales went, your guess on the next ones or how it turned out, your note,
 * and two ways on.
 */

/**
 * [width] is the card's; the first lines keep clear of a seal that hangs into this part ([besideSeal]). [grow] is how
 * far each bar has grown, read while drawing.
 */
@Composable
internal fun CardBody(
    card: CompanyCard,
    width: Dp,
    besideSeal: Boolean,
    centre: Dp,
    grow: (Int) -> Float,
    reminders: Set<String>,
    onOpenName: (String) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    modifier: Modifier = Modifier,
) {
    val t = TodayCardTokens
    val inner = width - t.side * 2
    Column(modifier.fillMaxWidth().padding(start = t.side, end = t.side, top = t.bodyTop, bottom = t.bodyFoot)) {
        Lead(card.lead, if (besideSeal) inner + t.side - centre - t.sealClear else inner, inner)
        if (card.bars.isNotEmpty()) {
            card.barsTitle?.let { Text(it, Modifier.padding(top = ThesisSpace.m), style = t.small, color = t.inkSoft) }
            SalesBars(card.bars, grow, Modifier.padding(top = if (card.barsTitle == null) ThesisSpace.m else ThesisSpace.xs))
        }
        card.guess?.let { guess ->
            Section { Guess(guess, inner) { more -> onGuess(TodayGuess(card.ticker, guess.quarterEnd, more, guess.baseline)) } }
        }
        card.outcome?.let { outcome ->
            Section {
                Balanced(outcome.title, ThesisType.capped(t.question), t.ink, inner)
                Text(outcome.text, Modifier.padding(top = ThesisSpace.s), style = t.small, color = t.ink)
            }
        }
        // The guess says when the results come; a card that is still being read knows nothing yet.
        if (card.guess == null && card.state != CardState.Reading) {
            Text(card.next, Modifier.padding(top = if (card.outcome == null) ThesisSpace.l else ThesisSpace.s), style = t.small, color = t.ink)
        }
        card.note?.let { note ->
            Section {
                Text(note.title, style = t.small, color = t.ink)
                Text(
                    TodayCardCopy.quoted(note.text), Modifier.padding(top = ThesisSpace.xs),
                    style = ThesisType.capped(t.note), color = t.ink, maxLines = NOTE_LINES, overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.height(t.sectionGap))
        WaysOn(card, reminders, onOpenName, onSetReminder)
        if (card.seal.growth.isNotEmpty()) {
            Balanced(TodayCardCopy.SEAL_HOW, t.key, t.inkSoft, inner, Modifier.padding(top = ThesisSpace.l))
        }
    }
}

private const val NOTE_LINES = 3

@Composable
private fun Section(content: @Composable () -> Unit) {
    HorizontalDivider(Modifier.padding(top = TodayCardTokens.sectionGap, bottom = ThesisSpace.l), ThesisSpace.border, TodayCardTokens.divider)
    content()
}

/** The first sentence. It runs around the seal: lines beside it are [beside] wide, those below it [full]. */
@Composable
private fun Lead(text: String, beside: Dp, full: Dp) {
    val t = TodayCardTokens
    val style = ThesisType.capped(t.lead)
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val split = remember(text, beside, full, style, density) {
        with(density) {
            val laid = measurer.measure(text, style, constraints = Constraints(maxWidth = beside.roundToPx()), density = density)
            val below = (0 until laid.lineCount).firstOrNull { laid.getLineTop(it) >= t.leadBesideSeal.toPx() }
            if (beside >= full || below == null) null else laid.getLineEnd(below - 1)
        }
    }
    Column(Modifier.heightIn(min = if (beside < full) t.leadMin else ThesisSpace.xxl).clearAndSetSemantics { this.text = AnnotatedString(text) }) {
        if (split == null) {
            Balanced(text, style, t.ink, beside)
        } else {
            Text(text.take(split).trim(), Modifier.width(beside), style = style, color = t.ink)
            Text(text.drop(split).trim(), style = style, color = t.ink)
        }
    }
}

/** [text] in lines of about the same length: no word is left alone on the last one. [width] is the room it has. */
@Composable
private fun Balanced(text: String, style: TextStyle, color: Color, width: Dp, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val narrowest = remember(text, style, width, density) {
        with(density) {
            fun lines(px: Int) = measurer.measure(text, style, constraints = Constraints(maxWidth = px), density = density).lineCount
            var fits = width.roundToPx()
            val count = lines(fits)
            var tooNarrow = fits / 2
            while (count > 1 && fits - tooNarrow > ThesisSpace.xs.roundToPx()) {
                val middle = (fits + tooNarrow) / 2
                if (lines(middle) > count) tooNarrow = middle else fits = middle
            }
            fits.toDp()
        }
    }
    Text(text, modifier.width(narrowest), style = style, color = color)
}

/**
 * One bar under the other from the same zero, each with its months and its amount. When large text leaves no room for a
 * bar between the words, the words stand over their bar.
 */
@Composable
private fun SalesBars(bars: List<SalesBar>, grow: (Int) -> Float, modifier: Modifier) {
    val t = TodayCardTokens
    val most = bars.maxOf { it.value }
    Layout(
        modifier = modifier,
        content = {
            bars.forEachIndexed { i, bar ->
                Text(bar.label, Modifier.semantics { contentDescription = "${bar.label}: ${TodayCardCopy.spokenMoney(bar.shown)}" }, style = t.small, color = t.ink)
                Spacer(Modifier.drawBehind {
                    val end = t.barEnd.toPx()
                    val length = size.width * (bar.value / most).toFloat() * grow(i)
                    // Square where it starts, round where it ends.
                    clipRect(right = length) {
                        drawRoundRect(if (i < bars.lastIndex) t.barBefore else t.ink, topLeft = center.copy(x = -end, y = 0f), size = Size(length + end, size.height), cornerRadius = CornerRadius(end))
                    }
                })
                Text(bar.shown, Modifier.clearAndSetSemantics {}, style = ThesisType.rowTitle, color = t.ink, softWrap = false)
            }
        },
    ) { measurables, constraints ->
        val width = constraints.maxWidth
        val rows = measurables.chunked(3)
        val gap = t.barColumnGap.roundToPx()
        val values = rows.map { it[2].measure(Constraints(maxWidth = width)) }
        val labels = rows.mapIndexed { i, row -> row[0].measure(Constraints(maxWidth = width - gap - values[i].width)) }
        val high = t.barHeight.roundToPx()
        val from = labels.maxOf { it.width } + gap
        val room = width - from - gap - values.maxOf { it.width }
        val stacked = room < t.barMin.roundToPx()
        val drawn = rows.map { it[1].measure(Constraints.fixed(if (stacked) width else room, high)) }
        val between = (if (stacked) ThesisSpace.m else t.barGap).roundToPx()
        val heights = rows.indices.map { i -> maxOf(labels[i].height, values[i].height).let { if (stacked) it + ThesisSpace.xs.roundToPx() + high else maxOf(it, high) } }
        layout(width, heights.sum() + between * (rows.size - 1)) {
            var y = 0
            rows.indices.forEach { i ->
                val words = if (stacked) maxOf(labels[i].height, values[i].height) else heights[i]
                labels[i].place(0, y + (words - labels[i].height) / 2)
                values[i].place(width - values[i].width, y + (words - values[i].height) / 2)
                drawn[i].place(if (stacked) 0 else from, y + if (stacked) heights[i] - high else (heights[i] - high) / 2)
                y += heights[i] + between
            }
        }
    }
}

/** The question and its two answers. For a screen reader the question names the pair. */
@Composable
private fun Guess(guess: GuessCard, width: Dp, onPick: (Boolean) -> Unit) {
    val t = TodayCardTokens
    val haptics = rememberHaptics()
    fun pick(more: Boolean) {
        if (guess.picked == more) return
        haptics.segment()
        onPick(more)
    }
    Column {
        Column(Modifier.selectableGroup().semantics { contentDescription = guess.question }) {
            Balanced(guess.question, ThesisType.capped(t.question), t.ink, width, Modifier.padding(bottom = ThesisSpace.m).clearAndSetSemantics {})
            Pair {
                Answer(guess.more, guess.picked == true) { pick(true) }
                Answer(guess.less, guess.picked == false) { pick(false) }
            }
        }
        Text(
            guess.how, Modifier.padding(top = ThesisSpace.m).semantics { liveRegion = LiveRegionMode.Polite },
            style = t.small, color = t.ink,
        )
    }
}

@Composable
private fun Answer(text: String, picked: Boolean, onPick: () -> Unit) {
    val t = TodayCardTokens
    val source = remember { MutableInteractionSource() }
    val spec = ThesisMotion.timed<Color>(LocalReducedMotion.current, ThesisMotion.Quick)
    val fill by animateColorAsState(if (picked) t.picked else t.unpicked, spec, label = "answer")
    Row(
        Modifier
            .thesisPress(source, scale = true, shape = ThesisShape.pill, tint = t.press)
            .clip(ThesisShape.pill)
            .background(fill)
            .border(if (picked) t.pickedLine else ThesisSpace.border, if (picked) t.ink else t.outline, ThesisShape.pill)
            .selectable(picked, source, indication = null, role = Role.RadioButton, onClick = onPick)
            .padding(horizontal = ThesisSpace.m, vertical = ThesisSpace.s),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Your answer has a tick; only the way on is solid white.
        if (picked) Icon(ThesisIcons.Small.Check, contentDescription = null, modifier = Modifier.size(t.tick), tint = t.ink)
        Text(
            lastWordsTogether(text), Modifier.weight(1f, fill = false).clearAndSetSemantics { this.text = AnnotatedString(text) },
            style = ThesisType.rowTitle, color = t.ink, textAlign = TextAlign.Center,
        )
    }
}

/** Its own page, and the one other thing that matters now: reading what it published, or a reminder. Never a third. */
@Composable
private fun WaysOn(card: CompanyCard, reminders: Set<String>, onOpenName: (String) -> Unit, onSetReminder: (TodayReminder, Boolean) -> Unit) {
    val t = TodayCardTokens
    val links = LocalUriHandler.current
    val haptics = rememberHaptics()
    val reminder = card.reminder
    val link = card.link
    Pair {
        PillButton(TodayPageCopy.open(card.name), t.ink, t.tonesOf(card.hue).deep, t.ink) { onOpenName(card.ticker) }
        if (link != null && (card.linkFirst || reminder == null)) {
            PillButton(TodayCardCopy.READ_ANNOUNCEMENT, Color.Transparent, t.ink, t.outline) { links.openUri(link) }
        } else if (reminder != null) {
            val set = reminder.id in reminders
            PillButton(if (set) TodayPageCopy.REMINDED else TodayPageCopy.REMIND, Color.Transparent, t.ink, t.outline, checked = set) {
                haptics.toggle(!set)
                onSetReminder(reminder, !set)
            }
        }
    }
}

/**
 * One or two buttons side by side, equally wide and high. When one needs more than half the width for a single line and
 * the other can spare it, it gets it; when a word would not fit in its half, they stand one under the other.
 */
@Composable
private fun Pair(content: @Composable () -> Unit) {
    Layout(content, Modifier.fillMaxWidth()) { measurables, constraints ->
        val gap = ThesisSpace.s.roundToPx()
        val room = constraints.maxWidth - gap * (measurables.size - 1)
        val half = room / measurables.size
        val beside = measurables.all { it.minIntrinsicWidth(Constraints.Infinity) <= half }
        val wants = measurables.map { it.maxIntrinsicWidth(Constraints.Infinity) }
        val widths = when {
            !beside -> wants.map { constraints.maxWidth }
            wants.any { it > half } && wants.sum() <= room -> wants.map { it + (room - wants.sum()) / wants.size }
            else -> wants.map { half }
        }
        val least = TodayCardTokens.pairMin.roundToPx()
        val high = if (beside) maxOf(least, measurables.indices.maxOf { measurables[it].maxIntrinsicHeight(widths[it]) }) else least
        val buttons = measurables.mapIndexed { i, it -> it.measure(Constraints(minWidth = widths[i], maxWidth = widths[i], minHeight = high)) }
        layout(constraints.maxWidth, if (beside) buttons.maxOf { it.height } else buttons.sumOf { it.height } + gap * (buttons.size - 1)) {
            var at = 0
            buttons.forEach {
                if (beside) it.place(at, 0) else it.place(0, at)
                at += (if (beside) it.width else it.height) + gap
            }
        }
    }
}
