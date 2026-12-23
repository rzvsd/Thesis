package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animate
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Velocity
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayPageCopy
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
import com.thesis.mobile.ui.today.StoryKind
import com.thesis.mobile.ui.today.StoryPage
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.story
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/*
 * Today in one minute: up to five full-screen pages, one thought and one engraving each. You set the pace: swipe, tap
 * (right two thirds on, left third back) or use the buttons. What the pages say is worked out in ui/today/TodayStory.kt,
 * one page is drawn in TodayStoryPage.kt.
 */

@Composable
fun TodayStoryScreen(
    view: TodayView?,
    failed: Boolean,
    reminders: Set<String>,
    padding: PaddingValues,
    onRefresh: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onClose: () -> Unit,
    startAt: Int = 0,
    memory: TodayMemory = TodayMemory(),
) {
    // The pages are dark in both themes, so the status bar keeps light icons.
    HeroUnderBars(collapsed = false)
    val page = rememberTodayPage(view, memory)
    LaunchedEffect(Unit) { if (view == null) onRefresh() }
    val pages = remember(page, reminders) { page?.story(reminders) }
    Box(Modifier.fillMaxSize().background(TodayStoryColors.frame)) {
        if (pages == null) StoryWaiting(failed, padding, onClose)
        else Story(pages, reminders, padding, startAt, onSetReminder, onClose)
    }
}

@Composable
private fun Story(
    pages: List<StoryPage>,
    reminders: Set<String>,
    padding: PaddingValues,
    startAt: Int,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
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
    val headlines = remember { StoryKind.entries.map { FocusRequester() } }

    fun go(to: Int) {
        if (to !in shown.indices) return
        scope.launch {
            if (reduced) state.scrollToPage(to) else state.animateScrollToPage(to, animationSpec = ThesisMotion.handOpen())
            headlines[shown[to.coerceAtMost(shown.lastIndex)].kind.ordinal].requestFocus()
        }
    }
    // A second tap while the page is still on its way goes one further.
    val turn by rememberUpdatedState { by: Int -> go((if (state.isScrollInProgress) state.targetPage else state.currentPage) + by) }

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
            StoryBar(pages.size, position, onClose, Modifier.padding(top = padding.calculateTopPadding()))
            BoxWithConstraints {
                val room = StoryRoom.of(maxWidth, maxHeight)
                HorizontalPager(
                    state = state,
                    modifier = Modifier.fillMaxSize().pointerInput(Unit) {
                        detectTapGestures { turn(if (it.x < size.width / 3f) -1 else 1) }
                    },
                    // The page beside this one is ready before the finger asks for it.
                    beyondViewportPageCount = 1,
                    flingBehavior = PagerDefaults.flingBehavior(state, snapAnimationSpec = ThesisMotion.run { if (reduced) timed(true, 0) else handOpen() }),
                    key = { shown[it].kind },
                ) { i ->
                    val page = shown[i]
                    StoryPageView(
                        page = page,
                        spokenPlace = TodayStoryCopy.card(i + 1, shown.size, page.kicker),
                        current = i == at,
                        room = room,
                        insets = insets,
                        away = if (reduced) StoryAtRest else ({ i - (state.currentPage + state.currentPageOffsetFraction) }),
                        drawn = { drawn(page.kind) },
                        headline = headlines[page.kind.ordinal],
                        reminded = page.reminder?.id in reminders,
                        onSetReminder = { reminder, on ->
                            haptics.toggle(on)
                            onSetReminder(reminder, on)
                        },
                    )
                }
            }
            StoryButtons(
                pages, at, position,
                onBack = { turn(-1) },
                onNext = { if (at == pages.lastIndex) onClose() else turn(1) },
                Modifier.padding(bottom = padding.calculateBottomPadding()),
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
        val foot = buttons.measure(loose)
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
 * How far each page's drawing is, 0 to 1. A drawing plays once, when its page is first well in view, and is finished
 * after that: also when you swipe on before it is done, turn the phone, or come back.
 */
@Composable
private fun rememberDrawings(pages: List<StoryPage>, state: PagerState, reduced: Boolean): (StoryKind) -> Float {
    var seen by rememberSaveable { mutableIntStateOf(0) }
    val progress = remember { StoryKind.entries.map { Animatable(if (seen and (1 shl it.ordinal) != 0) 1f else 0f) } }
    val now by rememberUpdatedState(pages)
    LaunchedEffect(state, reduced) {
        if (reduced) return@LaunchedEffect
        snapshotFlow {
            val position = state.currentPage + state.currentPageOffsetFraction
            now.filterIndexed { i, _ -> 1f - abs(i - position) > TodayStoryMotion.StartsAt }.map { it.kind }
        }.collect { inView ->
            inView.filter { progress[it.ordinal].value < 1f && !progress[it.ordinal].isRunning }.forEach { kind ->
                seen = seen or (1 shl kind.ordinal)
                launch {
                    progress[kind.ordinal].animateTo(
                        1f, ThesisMotion.timed(false, TodayStoryMotion.DrawMs, TodayStoryMotion.DrawDelayMs, ThesisMotion.Linear),
                    )
                }
            }
        }
    }
    return remember(reduced) { { kind -> if (reduced) 1f else progress[kind.ordinal].value } }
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
private fun StoryWaiting(failed: Boolean, padding: PaddingValues, onClose: () -> Unit) {
    val look = TodayStoryColors.calm
    Column(Modifier.fillMaxSize().drawBehind { drawRect(look.brush(size)) }) {
        StoryBar(0, StoryAtRest, onClose, Modifier.padding(top = padding.calculateTopPadding()))
        Text(
            if (failed) "${TodayPageCopy.LOAD_FAILED} ${TodayPageCopy.LOAD_FAILED_HOW}" else TodayPageCopy.LOADING,
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = TodayStorySize.side)
                .padding(top = TodayStorySize.barToPage),
            style = TodayStoryType.text,
            color = TodayStoryColors.ink,
        )
        StoryButton(TodayStoryCopy.BACK_TO_TODAY, look.top, onClose, Modifier.padding(horizontal = TodayStorySize.side).padding(bottom = padding.calculateBottomPadding() + TodayStorySize.barToPage))
    }
}
