package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.animate
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.pointer.util.addPointerInputChange
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.rememberTextMeasurer
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.components.LocalPageBackgroundCache
import com.thesis.mobile.ui.copy.TodayLandCopy
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.motion.ThesisHaptics
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.LandMotion
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.today.TodayLand
import com.thesis.mobile.ui.today.TodayPage
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/*
 * The landscape of dates: three engraved mountain ranges that move under a bead which stands still. A hill is a date,
 * its height is how much it matters, and the text below tells about the day under the bead.
 */

/** Where the landscape stands, so the rest of the page can send it to a day and find the bead. Kept over a rotation. */
@Stable
internal class TodayLandState(anchor: Long = NO_DAY, goal: Int = 0, risen: Boolean = false) {
    /** The day the numbers below are counted from. */
    internal var anchor: Long = anchor
        private set
    /** The day under the bead while the land moves. Read it in the draw phase only. */
    internal var at by mutableFloatStateOf(goal.toFloat())
        private set
    /** The stop where the land stands or is going to. */
    internal var goal by mutableIntStateOf(goal)
        private set
    /** The day the text is about: the one under the bead, but not while the land flies. */
    internal var told by mutableIntStateOf(goal)
        private set
    internal var flying by mutableStateOf(false)
        private set
    /** 0 to 1: how far the ranges have come up. */
    internal var rise by mutableFloatStateOf(if (risen) 1f else 0f)
        private set
    internal var hasRisen: Boolean = risen
        private set
    /** Counts the frames in which only the names slide, to draw those too. */
    internal var frame by mutableIntStateOf(0)
        private set
    internal var wanted by mutableStateOf<LocalDate?>(null)

    private var under = goal
    private var speed = 0f
    private var move: Job? = null
    internal var bead: Offset = Offset.Unspecified
    internal var coordinates: LayoutCoordinates? = null

    /** Travels to [day] (the busiest days, further down the page), now or as soon as the landscape is on screen. */
    fun travelTo(day: LocalDate) {
        wanted = day
    }

    /** The middle of the bead in the root of the page; null while the landscape is not on screen. Ask when you need it. */
    fun beadInRoot(): Offset? = coordinates?.takeIf { it.isAttached && bead != Offset.Unspecified }?.localToRoot(bead)

    /** Counts from [today]. A new day starts again at today. */
    internal fun anchorAt(today: LocalDate) {
        if (anchor == today.toEpochDay()) return
        anchor = today.toEpochDay()
        stopMoving()
        place(0)
    }

    private fun place(day: Int) {
        goal = day
        told = day
        under = day
        at = day.toFloat()
        speed = 0f
        flying = false
    }

    internal val isMoving: Boolean get() = move?.isActive == true

    internal fun stopMoving() {
        move?.cancel()
        move = null
    }

    /** Moves to [day]; a [velocity] in days a second comes from the hand that let go. */
    internal fun go(day: Int, scope: CoroutineScope, reduced: Boolean, velocity: Float = 0f) {
        stopMoving()
        goal = day
        if (reduced) {
            at = day.toFloat()
            return
        }
        if (at == day.toFloat()) return
        val spec: FiniteAnimationSpec<Float> =
            if (abs(day - at) > LandMotion.FAR) ThesisMotion.journey(LandMotion.ARRIVED) else ThesisMotion.handSettle(LandMotion.ARRIVED)
        move = scope.launch {
            animate(at, day.toFloat(), velocity.coerceIn(-LandMotion.MAX_THROW, LandMotion.MAX_THROW), spec) { value, _ -> at = value }
        }
    }

    internal fun drag(to: Float, land: TodayLand) {
        at = to
        goal = land.nearest(to)
    }

    internal suspend fun rise(reduced: Boolean) {
        hasRisen = true
        if (reduced) rise = 1f
        if (rise < 1f) animate(rise, 1f, animationSpec = LandMotion.rise(rise)) { value, _ -> rise = value }
    }

    /**
     * Follows the land frame by frame for as long as something moves, and rests otherwise: how fast it goes, which stop is
     * under the bead ([onStop] when it changes) and the names sliding to their places.
     */
    internal suspend fun follow(land: TodayLand, art: LandArt, reduced: Boolean, onStop: () -> Unit) {
        var time = 0L
        var was = at
        snapshotFlow { at to rise }.collect {
            // One frame more than needed: the names learn their new place when the frame is drawn.
            var rest = 0
            while (rest < 2) withFrameNanos { now ->
                // Also for two frames at one time: a speed over no time would never be a number again.
                val seconds = ((now - time) / 1e9f).takeIf { it > 0f && it <= LONG_FRAME } ?: SHORT_FRAME
                time = now
                val sliding = art.names.ease(if (reduced) 1f else 1f - exp(-seconds * LandMotion.NAME_RATE))
                speed += (abs(at - was) / seconds - speed) * (1f - exp(-seconds * 25f))
                was = at
                flying = !reduced && speed > if (flying) LandMotion.CALM else LandMotion.FAST
                val stop = land.nearest(at)
                if (stop != under) {
                    under = stop
                    onStop()
                }
                if (!flying) told = stop
                if (sliding) frame++
                rest = if (sliding || flying) 0 else rest + 1
            }
        }
    }

    companion object {
        private const val NO_DAY = Long.MIN_VALUE
        private const val SHORT_FRAME = 1f / 60f
        private const val LONG_FRAME = 0.1f

        internal val Saver: Saver<TodayLandState, Any> = Saver(
            save = { listOf(it.anchor, it.goal, it.hasRisen) },
            restore = { (it as List<*>).let { saved -> TodayLandState(saved[0] as Long, saved[1] as Int, saved[2] as Boolean) } },
        )
    }
}

@Composable
internal fun rememberTodayLandState(): TodayLandState = rememberSaveable(saver = TodayLandState.Saver) { TodayLandState() }

/**
 * The landscape of dates and the text of the day under the bead. It takes the full width of the page and keeps the text to
 * the page's edge itself. [lift] 0 to 1 shifts the ranges against each other while the page scrolls; it is read while drawing.
 */
@Composable
internal fun TodayLandscape(
    page: TodayPage,
    state: TodayLandState,
    reminders: Set<String>,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
    modifier: Modifier = Modifier,
    lift: () -> Float = { 0f },
) {
    val fmt = LocalFmt.current
    val reduced = LocalReducedMotion.current
    val haptics = rememberHaptics()
    val scope = rememberCoroutineScope()
    val land = remember(page, fmt) { TodayLand(page, fmt) }
    state.anchorAt(page.today)
    val go = { day: Int, velocity: Float -> state.go(day, scope, reduced, velocity) }
    val step = { way: Int -> go(land.step(state.goal, way), 0f) }

    LaunchedEffect(state) { state.rise(reduced) }
    // New dates may take away the day the land stands on; a landscape that left the screen halfway arrives now.
    LaunchedEffect(land.stops, state.anchor) { if (!state.isMoving) go(land.nearest(state.goal.toFloat()), 0f) }
    LaunchedEffect(state.wanted) {
        state.wanted?.let { go(land.nearest(land.day(it).toFloat()), 0f) }
        state.wanted = null
    }

    Column(modifier.fillMaxWidth()) {
        LandPicture(land, state, reduced, haptics, lift, go, step)
        LandReadout(land, state, reduced, reminders, onSetReminder, onOpenDate, onStep = step)
    }
}

@Composable
private fun LandPicture(
    land: TodayLand,
    state: TodayLandState,
    reduced: Boolean,
    haptics: ThesisHaptics,
    lift: () -> Float,
    go: (Int, Float) -> Unit,
    step: (Int) -> Unit,
) {
    val p = LocalThesisPalette.current
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer(cacheSize = 0)
    val window = LocalPageBackgroundCache.current?.areaSize?.height ?: 0
    val height = with(density) {
        if (window == 0) LandSize.maxHeight else (window / 3f).toDp().coerceIn(LandSize.minHeight, LandSize.maxHeight)
    }
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val size = Size(constraints.maxWidth.toFloat(), with(density) { height.toPx() })
        val art = remember(land.scene, size, density, p, measurer) { LandArt(land.scene, size, LandLook.of(p), p, density, measurer) }
        LaunchedEffect(state, land, art, reduced) { state.follow(land, art, reduced, haptics::tick) }
        Spacer(
            Modifier
                .fillMaxWidth()
                .height(height)
                .onGloballyPositioned { state.coordinates = it }
                .landSemantics(land, state, go, step)
                .landDrag(state, land, art, go)
                .onKeyEvent { event ->
                    val move: () -> Unit = when (event.key) {
                        Key.DirectionRight -> ({ step(1) })
                        Key.DirectionLeft -> ({ step(-1) })
                        Key.MoveHome -> ({ go(land.stops.first(), 0f) })
                        Key.MoveEnd -> ({ go(land.stops.last(), 0f) })
                        else -> return@onKeyEvent false
                    }
                    if (event.type == KeyEventType.KeyDown) move()
                    true
                }
                .focusable(interactionSource = source)
                .drawWithContent {
                    state.frame
                    state.bead = art.draw(this, state.at, state.rise, if (reduced) 0f else lift())
                    if (focused) {
                        val inset = ThesisSpace.xs.toPx()
                        drawRoundRect(
                            p.focus, Offset(inset, inset), Size(size.width - inset * 2f, size.height - inset * 2f),
                            CornerRadius(LandSize.focus.toPx()), Stroke(ThesisSpace.borderFocus.toPx()),
                        )
                    }
                },
        )
    }
}

/** One thing that can be moved from date to date, not a drawing with loose words. */
private fun Modifier.landSemantics(land: TodayLand, state: TodayLandState, go: (Int, Float) -> Unit, step: (Int) -> Unit): Modifier = semantics {
    val stops = land.stops
    val index = stops.indexOf(land.nearest(state.goal.toFloat()))
    contentDescription = TodayLandCopy.LAND
    stateDescription = land.spoken(stops[index])
    if (stops.size > 1) {
        progressBarRangeInfo = ProgressBarRangeInfo(index.toFloat(), 0f..stops.lastIndex.toFloat(), stops.size - 2)
        setProgress { value ->
            // A reader that asks for a part of a step still wants to move on.
            val to = if (abs(value - index) < 1f) index + sign(value - index).toInt() else value.roundToInt()
            go(stops[to.coerceIn(stops.indices)], 0f)
            true
        }
    }
    customActions = listOf(
        CustomAccessibilityAction(TodayLandCopy.NEXT) { step(1); true },
        CustomAccessibilityAction(TodayLandCopy.PREVIOUS) { step(-1); true },
    )
}

/**
 * The land follows a finger that moves sideways, one to one, and then settles on a date. A finger that moves up or down
 * belongs to the page, and one that the system takes away (back from the edge) lets the land settle where it is.
 */
@Composable
private fun Modifier.landDrag(state: TodayLandState, land: TodayLand, art: LandArt, go: (Int, Float) -> Unit): Modifier {
    val now by rememberUpdatedState(land)
    val picture by rememberUpdatedState(art)
    val move by rememberUpdatedState(go)
    return pointerInput(state) {
        val day = LandSize.step.toPx()
        awaitEachGesture {
            val down = awaitFirstDown()
            val caught = state.isMoving
            state.stopMoving()
            val tracker = VelocityTracker().apply { addPointerInputChange(down) }
            val from = state.at
            var grip = Float.NaN
            while (true) {
                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                val way = change.position - down.position
                val taken = change.isConsumed
                tracker.addPointerInputChange(change)
                if (change.changedToUpIgnoreConsumed()) {
                    when {
                        grip.isNaN() && !caught && !taken -> move(now.nearest(picture.dayAt(change.position.x, state.at)), 0f)
                        grip.isNaN() || taken -> Unit
                        else -> {
                            val velocity = -tracker.calculateVelocity().x / day
                            move(now.release(state.at, velocity), velocity)
                            change.consume()
                        }
                    }
                    break
                }
                if (grip.isNaN()) {
                    if (taken || abs(way.y) > viewConfiguration.touchSlop && abs(way.y) >= abs(way.x)) break
                    if (abs(way.x) <= viewConfiguration.touchSlop) continue
                    grip = down.position.x + sign(way.x) * viewConfiguration.touchSlop
                }
                state.drag(now.held(from - (change.position.x - grip) / day), now)
                change.consume()
            }
            // Caught and let go, or taken over by the page or the system: settle on the nearest date.
            if (!state.isMoving) move(now.nearest(state.at), 0f)
        }
    }
}
