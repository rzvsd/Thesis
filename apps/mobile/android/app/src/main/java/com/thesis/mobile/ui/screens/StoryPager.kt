package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.animate
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Velocity
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.motion.ThesisHaptics
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.shell.HeroUnderBars
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.TodayStoryColors
import com.thesis.mobile.ui.theme.TodayStoryMotion
import com.thesis.mobile.ui.theme.TodayStorySize
import com.thesis.mobile.ui.theme.TodayStoryType
import com.thesis.mobile.ui.today.StoryPage
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/*
 * The pager of the full-screen stories: "Today in one minute" and the weekly company stories. One thought and one
 * engraving on each page. You set the pace: swipe, tap (right two thirds on, left third back) or use the buttons. One page
 * is drawn in TodayStoryPage.kt.
 */

/**
 * Null [pages]: there is nothing to tell yet, so [waiting] says why. [startAt] counts only when the story opens.
 * [onShown] is told of each page that has come to rest in view.
 */
@Composable
internal fun StoryPager(
    pages: List<StoryPage>?,
    waiting: String,
    padding: PaddingValues,
    startAt: Int,
    onClose: () -> Unit,
    reminders: Set<String> = emptySet(),
    onSetReminder: (TodayReminder, Boolean) -> Unit = { _, _ -> },
    onShown: (StoryPage) -> Unit = {},
    onOpenCompany: (String) -> Unit = {},
) {
    // The pages are dark in both themes, so the status bar keeps light icons.
    HeroUnderBars(collapsed = false)
    // The shell gives this entry no top bar, so its padding does not hold the clock and camera line. Without it the
    // cross lies under the clock, where the system takes the tap.
    val underClock = WindowInsets.statusBars.union(WindowInsets.displayCutout).asPaddingValues().calculateTopPadding()
    BoxWithConstraints(Modifier.fillMaxSize().background(TodayStoryColors.frame)) {
        val room = StoryRoom.of(maxWidth, maxHeight, padding, LocalLayoutDirection.current, LocalDensity.current.fontScale)
            .clearOf(underClock)
        if (pages == null) StoryWaiting(waiting, room, onClose)
        else Story(pages, reminders, room, startAt, onSetReminder, onShown, onOpenCompany, onClose)
    }
}

@Composable
private fun Story(
    pages: List<StoryPage>,
    reminders: Set<String>,
    room: StoryRoom,
    startAt: Int,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onShown: (StoryPage) -> Unit,
    onOpenCompany: (String) -> Unit,
    onClose: () -> Unit,
) {
    val reduced = LocalReducedMotion.current
    val haptics = rememberHaptics()
    val scope = rememberCoroutineScope()
    val shown by rememberUpdatedState(pages)
    val state = rememberPagerState(startAt.coerceIn(pages.indices)) { shown.size }
    val at = state.currentPage.coerceIn(pages.indices)
    val position: () -> Float = remember(state, reduced) {
        if (reduced) ({ state.currentPage.toFloat() }) else ({ state.currentPage + state.currentPageOffsetFraction })
    }
    val drawn = rememberDrawings(pages, state, reduced)
    val headlines = remember { mutableMapOf<String, FocusRequester>() }
    fun headline(page: StoryPage) = headlines.getOrPut(page.key) { FocusRequester() }

    fun go(to: Int) {
        if (to !in shown.indices) return
        scope.launch {
            if (reduced) {
                state.scrollToPage(to)
            } else {
                // A tap on a moving page stops the pager first, which then starts to settle; this one comes after that.
                if (state.isScrollInProgress) withFrameNanos { }
                state.animateScrollToPage(to, animationSpec = ThesisMotion.handOpen())
            }
            headline(shown[to.coerceAtMost(shown.lastIndex)]).requestFocus()
        }
    }
    // Pressed again while a page is still on its way, it goes one further.
    fun turn(by: Int) = go((if (state.isScrollInProgress) state.targetPage else state.currentPage) + by)
    val tap by rememberUpdatedState { left: Boolean, from: Int -> go(if (left) from - 1 else from + 1) }

    // The second tap of a double tap on the button that opened the story is not meant for its first page.
    val doubleTap = LocalViewConfiguration.current.doubleTapTimeoutMillis
    var listening by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(doubleTap)
        listening = true
    }

    val tellShown by rememberUpdatedState(onShown)
    LaunchedEffect(state) { snapshotFlow { shown.getOrNull(state.settledPage) }.collect { page -> page?.let(tellShown) } }

    val close by rememberUpdatedState(onClose)
    val density = LocalDensity.current
    val pull = remember(density, reduced, haptics) {
        with(density) {
            StoryPull(scope, TodayStorySize.closeAt.toPx(), TodayStorySize.closeSpeed.toPx(), reduced, haptics) { close() }
        }
    }
    val insets = remember { StoryInsets() }
    val title = TodayStoryCopy.card(at + 1, pages.size, pages[at].kicker)
    Layout(
        content = {
            StoryBar(pages.size, at, position, room, onClose)
            HorizontalPager(
                state = state,
                modifier = Modifier.pointerInput(state) { detectPageTaps(state) { x, from -> if (listening) tap(x < size.width / 3f, from) } },
                // The page beside this one is ready before the finger asks for it.
                beyondViewportPageCount = 1,
                flingBehavior = PagerDefaults.flingBehavior(state, snapAnimationSpec = if (reduced) ThesisMotion.timed(true, 0) else ThesisMotion.handOpen()),
                key = { shown[it].key },
            ) { i ->
                val page = shown[i]
                StoryPageView(
                    page = page,
                    spokenPlace = TodayStoryCopy.card(i + 1, shown.size, page.kicker),
                    current = i == at,
                    room = room,
                    insets = insets,
                    away = if (reduced) StoryAtRest else ({ i - (state.currentPage + state.currentPageOffsetFraction) }),
                    drawn = { drawn(page.key) },
                    headline = headline(page),
                    reminded = page.reminder?.id in reminders,
                    onSetReminder = { reminder, on ->
                        haptics.toggle(on)
                        onSetReminder(reminder, on)
                    },
                    onOpenCompany = onOpenCompany,
                )
            }
            StoryButtons(
                pages, at, position, room,
                onBack = { turn(-1) },
                onNext = { if (at == pages.lastIndex) onClose() else turn(1) },
            )
        },
        modifier = Modifier
            .fillMaxSize()
            .semantics { paneTitle = title }
            .nestedScroll(pull)
            .graphicsLayer {
                val y = pull.pulled
                translationY = y * TodayStoryMotion.PullFollow
                val s = 1f - y / this.density * TodayStoryMotion.PullShrink
                scaleX = s
                scaleY = s
                if (y > 0f) {
                    shape = TodayStorySize.page(y / size.height)
                    clip = true
                }
            },
    ) { (bar, pager, buttons), constraints ->
        // The buttons are as high as their words need; the pages keep that much room free.
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val top = bar.measure(loose)
        // Beside a drawing, the buttons stay under the words.
        val foot = buttons.measure(if (room.beside) loose.copy(maxWidth = loose.maxWidth / 2) else loose)
        insets.top = top.height
        insets.bottom = foot.height
        val all = pager.measure(constraints)
        layout(constraints.maxWidth, constraints.maxHeight) {
            all.place(0, 0)
            top.place(0, 0)
            foot.place(0, constraints.maxHeight - foot.height)
        }
    }
}

private val StoryAtRest: () -> Float = { 0f }

/**
 * Taps on the pages, with the page each is meant for. People tap on fast, so a tap also counts while a page is still
 * moving, when the pager itself would only take it as a hand that stops the page. Holding is not tapping.
 */
private suspend fun PointerInputScope.detectPageTaps(state: PagerState, onTap: (x: Float, from: Int) -> Unit) = awaitEachGesture {
    val first = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
    val moving = state.isScrollInProgress
    val from = if (moving) state.targetPage else state.currentPage
    val up = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
        if (moving) {
            upInPlace(first)
        } else {
            // Not when something on the page took it, such as the reminder.
            awaitFirstDown()
            waitForUpOrCancellation()
        }
    }
    if (up != null) onTap(up.position.x, from)
}

/** The finger of [down] going up where it came down, whoever else has used the touch; null when it moved away. */
private suspend fun AwaitPointerEventScope.upInPlace(down: PointerInputChange): PointerInputChange? {
    while (true) {
        val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: return null
        if ((change.position - down.position).getDistance() > viewConfiguration.touchSlop) return null
        if (change.changedToUpIgnoreConsumed()) return change
    }
}

/**
 * How far each page's drawing is, 0 to 1. A drawing plays once, when its page is first well in view, and is finished
 * after that: also when you swipe on before it is done, turn the phone, or come back.
 */
@Composable
private fun rememberDrawings(pages: List<StoryPage>, state: PagerState, reduced: Boolean): (String) -> Float {
    // The keys of the pages whose drawing has started.
    var seen by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    val progress = remember { mutableMapOf<String, Animatable<Float, AnimationVector1D>>() }
    fun of(key: String) = progress.getOrPut(key) { Animatable(if (key in seen) 1f else 0f) }
    val now by rememberUpdatedState(pages)
    LaunchedEffect(state, reduced) {
        if (reduced) return@LaunchedEffect
        snapshotFlow {
            val position = state.currentPage + state.currentPageOffsetFraction
            now.filterIndexed { i, _ -> 1f - abs(i - position) > TodayStoryMotion.StartsAt }.map { it.key }
        }.collect { inView ->
            inView.filter { of(it).value < 1f && !of(it).isRunning }.forEach { key ->
                val drawing = of(key)
                if (key !in seen) seen = ArrayList(seen + key)
                launch {
                    drawing.animateTo(
                        1f, ThesisMotion.timed(false, TodayStoryMotion.DrawMs, TodayStoryMotion.DrawDelayMs, ThesisMotion.Linear),
                    )
                }
            }
        }
    }
    return remember(reduced) { { key -> if (reduced) 1f else of(key).value } }
}

/** The room the bars at the top and the bottom take, in px. Set by the story's layout before its pages are measured. */
internal class StoryInsets {
    var top by mutableIntStateOf(0)
    var bottom by mutableIntStateOf(0)
}

/**
 * Pulling the story down from the top of a page: it follows the finger, closes when it is far or fast enough, and goes
 * back to its place otherwise. A page that scrolls inside itself (large text) scrolls first.
 */
private class StoryPull(
    private val scope: CoroutineScope,
    private val far: Float,
    private val fast: Float,
    private val reduced: Boolean,
    private val haptics: ThesisHaptics,
    private val onClose: () -> Unit,
) : NestedScrollConnection {
    /** How far the finger has pulled, in px. */
    var pulled by mutableFloatStateOf(0f)
        private set

    override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput || pulled <= 0f || available.y >= 0f) return Offset.Zero
        val back = maxOf(available.y, -pulled)
        pulled += back
        return Offset(0f, back)
    }

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
        val before = pulled
        pulled += available.y
        if (before < far && pulled >= far) haptics.threshold()
        return Offset(0f, available.y)
    }

    override suspend fun onPreFling(available: Velocity): Velocity {
        if (pulled <= 0f) return Velocity.Zero
        if (pulled >= far || available.y >= fast) onClose()
        // Also when it closes: the page is in its place while the shell takes it away.
        scope.launch {
            if (reduced) pulled = 0f
            else animate(pulled, 0f, animationSpec = ThesisMotion.spatialSlow()) { value, _ -> pulled = value.coerceAtLeast(0f) }
        }
        return available
    }
}

/** Before there is anything to tell: the frame, one sentence and the way back. */
@Composable
private fun StoryWaiting(text: String, room: StoryRoom, onClose: () -> Unit) {
    val look = TodayStoryColors.calm
    Column(Modifier.fillMaxSize().drawBehind { drawRect(look.brush(size)) }) {
        StoryBar(0, 0, StoryAtRest, room, onClose)
        Text(
            text,
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = room.start, end = room.end, top = TodayStorySize.barToPage),
            style = TodayStoryType.text,
            color = TodayStoryColors.ink,
        )
        StoryButton(TodayStoryCopy.BACK_TO_TODAY, look.top, onClose, Modifier.padding(start = room.start, end = room.end, bottom = room.bottom + TodayStorySize.barToPage))
    }
}
