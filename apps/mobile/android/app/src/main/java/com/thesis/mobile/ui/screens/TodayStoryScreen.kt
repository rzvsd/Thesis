package com.thesis.mobile.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.shell.HeroUnderBars
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.theme.TodayFill
import com.thesis.mobile.ui.theme.TodaySize
import com.thesis.mobile.ui.today.StoryStep
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.TodayPage

/* Today in one minute: up to five coloured cards, one thought each. The same facts as the page, read one by one. */

private fun lookOf(step: StoryStep): TodayFill = when (step) {
    StoryStep.News -> TodayColors.storyNews
    StoryStep.Companies -> TodayColors.storyCompanies
    StoryStep.Coming -> TodayColors.storyComing
    StoryStep.Dates -> TodayColors.storyDates
    StoryStep.Done -> TodayColors.storyDone
}

private fun kickerOf(step: StoryStep, page: TodayPage): String = when (step) {
    StoryStep.News -> TodayPageCopy.longDay(page.today)
    StoryStep.Companies -> TodayPageCopy.STORY_FOR_YOU
    StoryStep.Coming -> TodayPageCopy.STORY_COMING
    StoryStep.Dates -> TodayPageCopy.STORY_DATES
    StoryStep.Done -> TodayPageCopy.STORY_DONE
}

private fun leadsTo(next: StoryStep?): String = when (next) {
    StoryStep.Companies -> TodayPageCopy.TO_COMPANIES
    StoryStep.Coming -> TodayPageCopy.TO_COMING
    StoryStep.Dates -> TodayPageCopy.TO_DATES
    StoryStep.Done -> TodayPageCopy.TO_DONE
    StoryStep.News, null -> TodayPageCopy.BACK_TO_TODAY
}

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
    // The frame is dark in both themes, so the status bar keeps light icons.
    HeroUnderBars(collapsed = false)
    val page = rememberTodayPage(view, memory)
    LaunchedEffect(Unit) { if (view == null) onRefresh() }
    var at by rememberSaveable { mutableIntStateOf(startAt) }
    val steps = page?.steps().orEmpty()
    val step = steps.getOrNull(at.coerceIn(0, (steps.size - 1).coerceAtLeast(0))) ?: StoryStep.News
    val index = steps.indexOf(step).coerceAtLeast(0)
    val look = lookOf(step)
    val reduced = LocalReducedMotion.current
    val fill by animateColorAsState(look.fill, ThesisMotion.timed(reduced, ThesisMotion.Base), label = "story-fill")

    Box(Modifier.fillMaxSize().background(TodayColors.storyFrame).padding(top = padding.calculateTopPadding())) {
        Column(
            Modifier
                .fillMaxSize()
                .clip(TodaySize.storyFrame)
                .background(fill)
                .padding(bottom = padding.calculateBottomPadding())
                .padding(top = ThesisSpace.xs, bottom = ThesisSpace.l),
        ) {
            StoryBars(steps, index, page, look, onGo = { at = it }, onClose = onClose)
            if (page == null) {
                Text(
                    if (failed) "${TodayPageCopy.LOAD_FAILED} ${TodayPageCopy.LOAD_FAILED_HOW}" else TodayPageCopy.LOADING,
                    Modifier.weight(1f).padding(ThesisSpace.xl),
                    style = ThesisType.lede,
                    color = look.ink,
                )
            } else {
                AnimatedContent(
                    targetState = step,
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    transitionSpec = {
                        fadeIn(ThesisMotion.timed(reduced, ThesisMotion.Base, delayMillis = ThesisMotion.CrossfadeDelay)) togetherWith
                            fadeOut(ThesisMotion.timed(reduced, ThesisMotion.Quick))
                    },
                    label = "story",
                ) { shown ->
                    Column(
                        Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = ThesisSpace.xl)
                            .padding(top = ThesisSpace.l),
                        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xl),
                    ) {
                        // The card on its way out keeps its own ink, not the next card's.
                        val ink = lookOf(shown).ink
                        when (shown) {
                            StoryStep.News -> NewsCard(page, ink)
                            StoryStep.Companies -> CompaniesCard(page, lookOf(shown))
                            StoryStep.Coming -> ComingCard(page, ink)
                            StoryStep.Dates -> DatesCard(page, ink, reminders, onSetReminder)
                            StoryStep.Done -> DoneCard(ink, page.remindersAhead(reminders))
                        }
                    }
                }
            }
            Row(
                Modifier.padding(horizontal = ThesisSpace.xl).padding(top = ThesisSpace.m),
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s),
            ) {
                if (index > 0) PillButton(TodayPageCopy.BACK, Color.Transparent, look.ink, look.ink) { at = index - 1 }
                val next = steps.getOrNull(index + 1)
                PillButton(leadsTo(next), look.ink, look.fill, look.ink, Modifier.weight(1f)) {
                    if (next == null) onClose() else at = index + 1
                }
            }
        }
    }
}

@Composable
private fun StoryBars(steps: List<StoryStep>, index: Int, page: TodayPage?, look: TodayFill, onGo: (Int) -> Unit, onClose: () -> Unit) {
    val ink = look.ink
    Column(Modifier.padding(start = ThesisSpace.xl, end = ThesisSpace.s)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(TodaySize.storyBarGap)) {
            steps.forEachIndexed { i, step ->
                Box(
                    Modifier
                        .weight(1f)
                        .height(ThesisSpace.touchMin)
                        .clickable { onGo(i) }
                        .clearAndSetSemantics {
                            contentDescription = TodayPageCopy.storyCard(i + 1, steps.size, page?.let { kickerOf(step, it) }.orEmpty())
                            role = Role.Tab
                            selected = i == index
                            onClick { onGo(i); true }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(TodaySize.storyBar)
                            .clip(ThesisShape.pill)
                            .background(if (i <= index) ink else look.faint),
                    )
                }
            }
            if (steps.isEmpty()) Spacer(Modifier.weight(1f))
            ThesisIconButton(ThesisIcons.Close, contentDescription = TodayPageCopy.CLOSE, onClick = onClose, tint = ink)
        }
        if (page != null) Text(kickerOf(steps[index], page), style = ThesisType.body, color = ink)
    }
}

@Composable
private fun Headline(text: String, ink: Color) {
    Text(text, Modifier.semantics { heading() }, style = ThesisType.capped(ThesisType.display), color = ink)
}

@Composable
private fun NewsCard(page: TodayPage, ink: Color) {
    val letter = page.letter()
    Headline(letter.headline, ink)
    StoryDrawing(letter.mood, Modifier.fillMaxWidth())
    val text = letter.news.joinToString("") { it.text }.trim()
    if (text.isNotEmpty()) Text(text, style = ThesisType.lede, color = ink)
}

@Composable
private fun CompaniesCard(page: TodayPage, look: TodayFill) {
    val ink = look.ink
    val cards = page.cards()
    var open by rememberSaveable { mutableStateOf(cards.firstOrNull { it.hasNews }?.ticker) }
    Headline(page.touches(), ink)
    Column {
        cards.forEach { card ->
            val expanded = card.ticker == open
            Box(Modifier.fillMaxWidth().height(ThesisSpace.border).background(look.faint))
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button) { open = if (expanded) null else card.ticker }
                    .semantics { stateDescription = if (expanded) "Expanded" else "Collapsed" }
                    .heightIn(min = ThesisSpace.rowMinComfortableTwoLine),
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(card.name, Modifier.weight(1f), style = ThesisType.capped(ThesisType.kpiValue), color = ink)
                val tag = if (card.hasNews) TodayColors.storyNews else null
                Text(
                    if (tag != null) TodayPageCopy.TAG_NEWS else TodayPageCopy.TAG_QUIET,
                    Modifier
                        .clip(ThesisShape.pill)
                        .then(if (tag != null) Modifier.background(tag.fill) else Modifier)
                        .padding(horizontal = ThesisSpace.m, vertical = ThesisSpace.xs),
                    style = ThesisType.rowTitle,
                    color = tag?.ink ?: ink,
                )
            }
            if (expanded) {
                Text("${card.lead} ${card.next}", Modifier.padding(bottom = ThesisSpace.l), style = ThesisType.body, color = ink)
            }
        }
    }
}

@Composable
private fun ComingCard(page: TodayPage, ink: Color) {
    val event = page.storyEvent() ?: return
    Headline(page.remember(event), ink)
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        Text(page.whenLong(event), style = ThesisType.rowTitle, color = ink)
        Text(event.title, style = ThesisType.capped(ThesisType.headline), color = ink)
        Text(event.text, style = ThesisType.lede, color = ink)
    }
    event.figures?.let { FigureColumns(it, bar = ink, label = ink, value = ink, tall = true) }
    event.points?.let { points ->
        Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            Text(points.title, style = ThesisType.rowTitle, color = ink)
            points.items.forEach { Text("•  $it", style = ThesisType.body, color = ink) }
        }
    }
}

@Composable
private fun DatesCard(page: TodayPage, ink: Color, reminders: Set<String>, onSetReminder: (TodayReminder, Boolean) -> Unit) {
    val tiles = page.tiles()
    var pickedRow by rememberSaveable { mutableIntStateOf(tiles.indexOfFirst { it.events.isNotEmpty() }) }
    val picked = tiles.getOrNull(pickedRow)?.takeIf { it.events.isNotEmpty() } ?: tiles.firstOrNull { it.events.isNotEmpty() }
    Headline(TodayPageCopy.STORY_TAP_A_DAY, ink)
    DayTiles(
        tiles,
        page.today,
        colors = { tile ->
            when {
                tile.day == picked?.day -> TodayColors.storyDayPicked
                tile.events.isNotEmpty() -> TodayColors.storyDay
                else -> null
            }
        },
        picked = picked?.day,
        tall = true,
        quiet = TodayColors.storyDayQuiet,
        now = ink,
        line = Color.Transparent,
    ) { tile -> pickedRow = tiles.indexOf(tile) }
    if (picked == null) return
    Box(Modifier.fillMaxWidth().height(ThesisSpace.borderFocus).background(ink))
    picked.events.forEach { event ->
        Column(verticalArrangement = Arrangement.spacedBy(TodaySize.storyBarGap)) {
            Text(page.whenLong(event), style = ThesisType.body, color = ink)
            Text(event.title, style = ThesisType.capped(ThesisType.headline), color = ink)
            Text(event.text, style = ThesisType.body, color = ink)
            page.reminder(event)?.let { reminder ->
                val set = reminder.id in reminders
                PillButton(
                    if (set) TodayPageCopy.REMINDED else TodayPageCopy.REMIND,
                    if (set) ink else Color.Transparent,
                    if (set) TodayColors.storyDayPicked.ink else ink,
                    ink,
                    Modifier.padding(top = ThesisSpace.xs),
                    checked = set,
                ) { onSetReminder(reminder, !set) }
            }
        }
    }
}

@Composable
private fun DoneCard(ink: Color, reminders: Int) {
    Spacer(Modifier.height(ThesisSpace.xxl))
    DoneDrawing(Modifier.size(TodaySize.storyDone))
    Headline(TodayPageCopy.STORY_UP_TO_DATE, ink)
    Text(TodayPageCopy.doneText(reminders), style = ThesisType.lede, color = ink)
}
