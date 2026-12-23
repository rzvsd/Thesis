package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.TodayGuess
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex

/*
 * The company cards of Today: share certificates in a folder, each lying over the foot of the one before it. One opens
 * under the finger, and the sales that have just arrived are engraved on their line once.
 *
 * Everything that moves is a CardMotion, read while laying out or drawing: no card is composed again for a frame.
 */

/**
 * How the page's gold bead meets a card. When a card is ready to be engraved, [rule] is the left end of its empty rule,
 * in the root, and follows the scroll. A page that lets a bead fly there makes this with [beadFlies] and calls [start]
 * when it lands; without that (or when the page does not come within two seconds) the card starts by itself.
 */
@Stable
internal class CardEngraving(val beadFlies: Boolean = false) {
    var rule: Offset? by mutableStateOf(null)
        internal set
    internal var landed by mutableStateOf(false)

    fun start() {
        landed = true
    }
}

@Composable
internal fun rememberCardEngraving(beadFlies: Boolean = false): CardEngraving = remember(beadFlies) { CardEngraving(beadFlies) }

/**
 * The company cards, stacked; [open] is the ticker of the open one. [onSalesSeen] once the sales of a card with
 * `engrave` have been shown.
 *
 * [light] moves the light on the seals: how far the stack has come up the window, 0 (its top is at the lower edge) to
 * about 1.4. It is read while drawing. [clearTop] is the part of the window's top that a bar covers.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun CompanyCards(
    cards: List<CompanyCard>,
    open: String?,
    reminders: Set<String>,
    onToggle: (String) -> Unit,
    onOpenName: (String) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    onSalesSeen: (String, LocalDate) -> Unit,
    modifier: Modifier = Modifier,
    light: () -> Float = { TodayCardTokens.LIGHT_REST },
    engraving: CardEngraving = rememberCardEngraving(),
    clearTop: Dp = 0.dp,
    /** Counts how often somebody asked for the card that is already open: it comes into view again. */
    asked: Int = 0,
) {
    if (cards.isEmpty()) return
    val reduced = LocalReducedMotion.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    var fanned by rememberSaveable { mutableStateOf(false) }
    val stack = remember { CardStack() }
    val tickers = cards.map { it.ticker }
    stack.order = tickers.map { stack.of(it, isOpen = it == open) }
    val reveal = remember { BringIntoViewRequester() }

    BoxWithConstraints(modifier.fillMaxWidth()) {
        val width = maxWidth
        LaunchedEffect(asked) {
            if (asked > 0 && open != null) reveal.bringIntoView(stack.placeOf(stack.of(open, isOpen = true), width, clearTop, density))
        }
        Layout(
            modifier = Modifier
                .bringIntoViewRequester(reveal)
                .onGloballyPositioned { at ->
                    stack.window = at.findRootCoordinates().size.height
                    if (!fanned && at.positionInRoot().y < stack.window * TodayCardTokens.FAN_AT) {
                        fanned = true
                        if (!reduced) stack.fan(scope, at.positionInRoot().y, with(density) { TodayCardTokens.fanStep.toPx() })
                    }
                },
            content = {
                cards.forEachIndexed { i, card ->
                    key(card.ticker) {
                        Certificate(
                            card, i, i == cards.lastIndex, width, stack, engraving, open, reminders, if (reduced) RestingLight else light,
                            onToggle, onOpenName, onSetReminder, onGuess, onSalesSeen,
                        ) { motion ->
                            reveal.bringIntoView(stack.placeOf(motion, width, clearTop, density))
                        }
                    }
                }
            },
        ) { measurables, constraints ->
            val placed = measurables.map { it.measure(Constraints.fixedWidth(constraints.maxWidth)) }
            val under = TodayCardTokens.under.roundToPx()
            layout(constraints.maxWidth, placed.sumOf { it.height } - under * (placed.size - 1)) {
                var y = 0
                placed.forEachIndexed { i, card ->
                    card.placeWithLayer(0, y) { translationY = stack.fanOf(i, TodayCardTokens.fanStep.toPx()) }
                    y += card.height - under
                }
            }
        }
    }
}

private val RestingLight = { TodayCardTokens.LIGHT_REST }

/** Everything that moves on one card. */
@Stable
internal class CardMotion(isOpen: Boolean) {
    /** 0 closed, 1 open. */
    val open = Animatable(if (isOpen) 1f else 0f, TodayCardTokens.OPEN_REST)
    /** The seal being cut anew, and the bars growing: one clock each, 0 to 1. */
    val seal = Animatable(1f)
    val bars = Animatable(1f)
    /** The number being engraved, and the bead that comes before it. */
    val cut = Animatable(0f)
    val bead = Animatable(0f)
    /** How far below its place the card still is, in px. */
    val fan = Animatable(0f)
    val showsBody by derivedStateOf { open.value > 0f }
    /** Its rule is well inside the window. */
    var inSight by mutableStateOf(false)
    /** The left end of its rule, in the root. */
    var ruleAt = Offset.Zero
    /** It is this card's turn, and the page's bead is on its way. */
    var takesBead = false
    /** Measured heights, in px. */
    var head = 0
    var body = 0
}

/** The cards' motions, kept while their order changes. */
@Stable
internal class CardStack {
    private val motions = HashMap<String, CardMotion>()
    var order: List<CardMotion> = emptyList()
    var window = 0
    /** One number is engraved at a time. */
    val hand = Mutex()

    fun of(ticker: String, isOpen: Boolean): CardMotion = motions.getOrPut(ticker) { CardMotion(isOpen) }

    /** Cards that are still below the window's edge start further down and slide up, one after the other. */
    fun fan(scope: CoroutineScope, top: Float, step: Float) {
        var y = top
        order.forEachIndexed { i, motion ->
            if (i > 0 && y >= window) scope.launch {
                motion.fan.snapTo(i * step)
                TodayCardTokens.fanWait(i)
                motion.fan.animateTo(0f, ThesisMotion.handOpen())
            }
            y += motion.head
        }
    }

    /** Never more than [step] further from its neighbour than at rest: the paper underneath always reaches that far. */
    fun fanOf(place: Int, step: Float): Float {
        var offset = 0f
        for (i in 1..place) offset = order.getOrNull(i)?.fan?.value.let { (it ?: 0f).coerceIn(offset - step, offset + step) }
        return offset
    }

    /** Where the opened [motion] will lie once every other card is closed. A very tall card shows its head. */
    fun placeOf(motion: CardMotion, width: Dp, clearTop: Dp, density: Density): Rect = with(density) {
        val top = order.takeWhile { it !== motion }.sumOf { it.head }.toFloat()
        val margin = TodayCardTokens.reveal.toPx()
        val tall = (motion.head + motion.body + margin).coerceAtMost(window * TodayCardTokens.REVEAL_MAX - clearTop.toPx())
        Rect(0f, top - margin - clearTop.toPx(), width.toPx(), top + tall)
    }
}
