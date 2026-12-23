package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.center
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.platform.thesisCardShadow
import com.thesis.mobile.ui.theme.CardTones
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.TodayGuess
import java.time.LocalDate
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/*
 * One company card: its paper, how it opens, and the one time its new sales are engraved. What it says is in
 * TodayCardHead.kt and TodayCardBody.kt.
 */

private enum class Part { Seal, Head, Body }

/** One card. [onOpened] once its opened part has been measured: the page brings it into view. */
@Composable
internal fun Certificate(
    card: CompanyCard,
    place: Int,
    last: Boolean,
    width: Dp,
    stack: CardStack,
    engraving: CardEngraving,
    open: String?,
    reminders: Set<String>,
    light: () -> Float,
    onToggle: (String) -> Unit,
    onOpenName: (String) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    onSalesSeen: (String, LocalDate) -> Unit,
    onOpened: suspend (CardMotion) -> Unit,
) {
    val t = TodayCardTokens
    val p = LocalThesisPalette.current
    val reduced = LocalReducedMotion.current
    val motion = stack.of(card.ticker, open == card.ticker)
    val isOpen = open == card.ticker
    val fit = rememberHeadFit(card, width)
    val source = remember { MutableInteractionSource() }

    val anotherOpens by rememberUpdatedState(open != null && !isOpen)
    LaunchedEffect(isOpen) {
        if (isOpen == (motion.open.targetValue == 1f)) return@LaunchedEffect
        if (reduced) {
            motion.open.snapTo(if (isOpen) 1f else 0f)
            if (isOpen) onOpened(motion)
            return@LaunchedEffect
        }
        if (!isOpen) {
            // What has begun to be drawn is finished, whatever the card does.
            launch { motion.seal.animateTo(1f, tween(t.SealDraw)) }
            motion.open.animateTo(0f, if (anotherOpens) ThesisMotion.handOpen(t.OPEN_REST) else ThesisMotion.spatialSlow(t.OPEN_REST))
            return@LaunchedEffect
        }
        launch {
            motion.seal.snapTo(0f)
            motion.seal.animateTo(1f, tween(t.SealDraw, easing = ThesisMotion.Linear))
        }
        launch {
            motion.bars.snapTo(0f)
            motion.bars.animateTo(1f, tween(BARS_MS, easing = ThesisMotion.Linear))
        }
        launch {
            // One frame, so that the opened part has its height.
            withFrameNanos {}
            onOpened(motion)
        }
        motion.open.animateTo(1f, ThesisMotion.handOpen(t.OPEN_REST))
    }

    var seen by rememberSaveable { mutableStateOf<String?>(null) }
    Engrave(card, motion, stack.hand, engraving, seen) { end ->
        seen = end.toString()
        onSalesSeen(card.ticker, end)
    }
    val waits = card.engrave != null && card.engrave.toString() != seen
    val cut = { if (!waits || reduced) 1f else motion.cut.value }

    Layout(
        modifier = Modifier
            .semantics {
                isTraversalGroup = true
                traversalIndex = place.toFloat()
            }
            .thesisCardShadow(
                enabled = true,
                color = if (p.isLight) t.shadowLight else t.shadowDark,
                cornerRadius = t.corner,
                offsetY = -(if (p.isLight) t.shadowUpLight else t.shadowUpDark),
                blur = if (p.isLight) t.shadowBlurLight else t.shadowBlurDark,
                spread = 0.dp,
            )
            .clip(t.shape)
            .paper(t.tonesOf(card.hue)),
        content = {
            if (card.seal.growth.isNotEmpty()) {
                CardSeal(card, place, if (fit.wide) t.SEAL_BEHIND else 1f, { motion.seal.value }, { t.EaseOut.transform(cut()) }, light, Modifier.layoutId(Part.Seal))
            }
            Box(
                Modifier
                    .layoutId(Part.Head)
                    .thesisPress(source, tint = t.press)
                    .clickable(source, indication = null, role = Role.Button) { onToggle(card.ticker) }
                    .semantics {
                        stateDescription = if (isOpen) TodayCardCopy.EXPANDED else TodayCardCopy.COLLAPSED
                        contentDescription = listOfNotNull(card.spoken, card.outcome?.title, card.outcome?.text).let { if (seen == null) it.take(1) else it }.joinToString(" ")
                        // Says once what has just been engraved.
                        if (card.engrave != null || seen != null) liveRegion = LiveRegionMode.Polite
                    },
            ) {
                CardHead(
                    card, fit, cut, { motion.bead.value },
                    rule = if (waits) Modifier.onGloballyPositioned { motion.follow(it, engraving) } else Modifier,
                    modifier = Modifier.clearAndSetSemantics {},
                )
            }
            if (isOpen || motion.showsBody) {
                CardBody(
                    card, width, besideSeal = card.seal.growth.isNotEmpty() && !fit.wide && fit.number == null, fit.centre,
                    grow = { i -> t.EaseOut.transform(((motion.bars.value * BARS_MS - t.BarWait - i * t.BarStep) / t.BarGrow).coerceIn(0f, 1f)) },
                    reminders, onOpenName, onSetReminder, onGuess,
                    Modifier.layoutId(Part.Body).then(if (isOpen) Modifier else Modifier.clearAndSetSemantics {}),
                )
            }
        },
    ) { measurables, constraints ->
        fun part(part: Part) = measurables.firstOrNull { it.layoutId == part }
        val across = Constraints.fixedWidth(constraints.maxWidth)
        val seal = part(Part.Seal)?.measure(
            Constraints.fixed((t.seal / 2 + t.sealX).roundToPx(), (t.seal / 2 + t.sealY).roundToPx()),
        )
        val head = part(Part.Head)!!.measure(across)
        val body = part(Part.Body)?.measure(across)
        motion.head = head.height
        motion.body = body?.height ?: 0
        // The last card ends in its own frame; the others run on under the next one.
        val foot = if (last) t.lastFoot.roundToPx() else 0
        val more = (motion.body - foot).coerceAtLeast(0) * motion.open.value.coerceAtLeast(0f)
        layout(constraints.maxWidth, head.height + foot + more.roundToInt() + if (last) 0 else t.under.roundToPx()) {
            seal?.place(constraints.maxWidth - (t.seal / 2 + fit.centre).roundToPx(), 0)
            head.place(0, 0)
            body?.placeWithLayer(0, head.height) { alpha = ((motion.open.value - t.WORDS_FROM) / t.WORDS_OVER).coerceIn(0f, 1f) }
        }
    }
}

private const val BARS_MS = TodayCardTokens.BarWait + TodayCardTokens.BarStep + TodayCardTokens.BarGrow

/** Follows the empty rule at [at]: whether it is well in sight, and where the bead has to go. */
private fun CardMotion.follow(at: LayoutCoordinates, engraving: CardEngraving) {
    ruleAt = at.positionInRoot() + Offset(0f, at.size.height.toFloat())
    val height = at.findRootCoordinates().size.height
    inSight = ruleAt.y > height * TodayCardTokens.SIGHT_FROM && ruleAt.y < height * TodayCardTokens.SIGHT_TO
    if (takesBead) engraving.rule = ruleAt
}

/** The sales that have just arrived: once the card is well in sight, the bead cuts them into the empty rule. */
@Composable
private fun Engrave(
    card: CompanyCard, motion: CardMotion, hand: Mutex, engraving: CardEngraving, seen: String?, onSeen: (LocalDate) -> Unit,
) {
    val reduced = LocalReducedMotion.current
    val haptics = rememberHaptics()
    val report by rememberUpdatedState(onSeen)
    LaunchedEffect(card.engrave) {
        val end = card.engrave?.takeIf { it.toString() != seen } ?: return@LaunchedEffect
        var isCut = false
        while (!isCut) {
            snapshotFlow { motion.inSight }.first { it }
            // Another card may have been first; by then this one can be out of sight again.
            hand.withLock {
                if (motion.inSight) {
                    if (!reduced) motion.engrave(engraving)
                    isCut = true
                }
            }
        }
        haptics.confirm()
        report(end)
    }
}

private suspend fun CardMotion.engrave(engraving: CardEngraving) {
    cut.snapTo(0f)
    bead.snapTo(0f)
    val flown = engraving.beadFlies && try {
        engraving.landed = false
        engraving.rule = ruleAt
        takesBead = true
        withTimeoutOrNull(TodayCardTokens.BeadWait) { snapshotFlow { engraving.landed }.first { it } } == true
    } finally {
        takesBead = false
        engraving.rule = null
    }
    if (flown) bead.snapTo(1f) else bead.animateTo(1f, tween(TodayCardTokens.BeadIn))
    cut.animateTo(1f, tween(TodayCardTokens.Engrave, easing = ThesisMotion.Linear))
}

/** Two tones across the paper, light on its upper edge, and the hairline frame of a certificate. */
private fun Modifier.paper(tones: CardTones): Modifier = drawWithCache {
    val t = TodayCardTokens
    val angle = t.TONE_ANGLE / 180f * PI.toFloat()
    val along = Offset(cos(angle), sin(angle))
    val reach = size.width * along.x + size.height * along.y
    val from = size.center - along * (reach / 2f)
    val fill = Brush.linearGradient(listOf(tones.light, tones.deep), from, from + along * (reach * t.TONE_END))
    val edge = Brush.verticalGradient(listOf(t.edge, Color.Transparent), 0f, t.edgeLight.toPx())
    val line = ThesisSpace.border.toPx()
    val inset = t.frameInset.toPx()
    onDrawBehind {
        drawRect(fill)
        drawRoundRect(
            edge, Offset(line / 2f, line / 2f), Size(size.width - line, size.height), CornerRadius(t.corner.toPx() - line / 2f), style = Stroke(line),
        )
        drawRoundRect(
            t.frame, Offset(inset, inset), Size(size.width - inset * 2f, size.height - inset * 2f), CornerRadius(t.frameCorner.toPx()), style = Stroke(line),
        )
    }
}
