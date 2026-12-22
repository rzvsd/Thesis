package com.thesis.mobile.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.zIndex
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LoadingHairline
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.SkeletonText
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisRefreshBox
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.motion.ShimmerHost
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.shell.exceptTop
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.theme.TodayFill
import com.thesis.mobile.ui.theme.TodaySize
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.DayTile
import com.thesis.mobile.ui.today.LetterPart
import com.thesis.mobile.ui.today.LocalTodayClock
import com.thesis.mobile.ui.today.TodayPage
import java.time.LocalDate

/*
 * Today (DECISIONS D9): a short letter with tappable words, the followed companies as stacked cards, and the next two
 * weeks as days that open what happens on them. The full calendar and the one-minute story are their own pages.
 */

/** Cards on the page; the rest are one tap away in Names. */
private const val MAX_CARDS = 6

@Composable
fun TodayScreen(
    view: TodayView?,
    refreshing: Boolean,
    failed: Boolean,
    reminders: Set<String>,
    padding: PaddingValues,
    onRefresh: () -> Unit,
    onOpenName: (String) -> Unit,
    onOpenNames: () -> Unit,
    onAddName: () -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenStory: () -> Unit,
    onOpenPulse: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
) {
    val page = rememberTodayPage(view)
    val clock = LocalTodayClock.current
    val (open, setOpen) = rememberOpenDate()
    // Left open over midnight, or opened in the morning on yesterday's copy: ask once for the new day.
    val stale = view != null && page != null && (view.asOf?.atZone(clock.zone)?.toLocalDate() ?: LocalDate.MIN) < page.today
    LaunchedEffect(page?.today, stale) { if (stale) onRefresh() }

    Box(Modifier.fillMaxSize().padding(padding.exceptTop())) {
        when {
            page != null && view != null -> ThesisRefreshBox(
                refreshing = refreshing,
                onRefresh = onRefresh,
                indicatorTop = padding.calculateTopPadding(),
            ) {
                TodayList(
                    page, view, failed, reminders, padding, onOpenName, onOpenNames, onAddName, onOpenCalendar, onOpenStory,
                    onOpenPulse, onSetReminder, setOpen,
                )
            }
            failed && !refreshing -> Box(
                Modifier.padding(top = padding.calculateTopPadding()).padding(ThesisSpace.gutter),
            ) {
                ErrorState(TodayPageCopy.LOAD_FAILED, cause = TodayPageCopy.LOAD_FAILED_HOW, onRetry = onRefresh)
            }
            else -> TodaySkeleton(padding)
        }
    }
    if (page != null) TodayDateSheet(page, open, reminders, setOpen, onSetReminder, onOpenName)
}

@Composable
private fun TodayList(
    page: TodayPage,
    view: TodayView,
    failed: Boolean,
    reminders: Set<String>,
    padding: PaddingValues,
    onOpenName: (String) -> Unit,
    onOpenNames: () -> Unit,
    onAddName: () -> Unit,
    onOpenCalendar: () -> Unit,
    onOpenStory: () -> Unit,
    onOpenPulse: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
) {
    val p = LocalThesisPalette.current
    val fmt = LocalFmt.current
    val letter = page.letter()
    val cards = page.cards()
    var openCard by rememberSaveable { mutableStateOf<String?>(null) }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = padding.calculateTopPadding() + ThesisSpace.headerTop, bottom = ThesisSpace.xxl),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxl),
    ) {
        item(key = "letter") {
            Column(Modifier.padding(horizontal = ThesisSpace.xl), verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                Text(TodayPageCopy.longDay(page.today), style = ThesisType.body, color = p.ink2)
                Text(letter.headline, Modifier.semantics { heading() }, style = ThesisType.capped(ThesisType.title), color = p.ink)
                if (failed && view.asOf != null) InlineBanner(TodayPageCopy.older(fmt.stamp(view.asOf)), tone = BannerTone.Neutral)
                LetterText(letter.body, onOpenName) { id -> onOpenDate(OpenDate(id, null)) }
                PillButton(
                    TodayPageCopy.STORY, TodayColors.storyDates.fill, TodayColors.storyDates.ink, TodayColors.storyDates.fill,
                    onClick = onOpenStory,
                )
            }
        }
        item(key = "companies") {
            if (cards.isEmpty()) {
                PrimaryButton(TodayPageCopy.ADD_COMPANY, onAddName, Modifier.padding(horizontal = ThesisSpace.xl))
            } else {
                Column(Modifier.padding(horizontal = ThesisSpace.m)) {
                    Text(
                        TodayPageCopy.COMPANIES,
                        Modifier.padding(horizontal = ThesisSpace.s).padding(bottom = ThesisSpace.m).semantics { heading() },
                        style = ThesisType.capped(ThesisType.headline),
                        color = p.ink,
                    )
                    CardStack(
                        cards.take(MAX_CARDS), openCard, reminders,
                        onToggle = { openCard = if (openCard == it) null else it },
                        onOpenName = onOpenName,
                        onSetReminder = onSetReminder,
                    )
                    if (cards.size > MAX_CARDS) {
                        TextAction(TodayPageCopy.seeAll(cards.size), onOpenNames, Modifier.padding(horizontal = ThesisSpace.s), trailing = true)
                    }
                }
            }
        }
        item(key = "days") {
            Column(Modifier.padding(horizontal = ThesisSpace.xl), verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                Text(TodayPageCopy.NEXT_TWO_WEEKS, Modifier.semantics { heading() }, style = ThesisType.capped(ThesisType.headline), color = p.ink)
                DayTiles(page.tiles(), page.today) { tile -> tile.lead?.let { onOpenDate(OpenDate(it.id, tile.day)) } }
                PillButton(
                    TodayPageCopy.OPEN_CALENDAR, Color.Transparent, p.ink, p.ink,
                    Modifier.fillMaxWidth(), onClick = onOpenCalendar,
                )
                TextAction(TodayPageCopy.READ_PULSE, onOpenPulse, trailing = true)
            }
        }
    }
}

/** The letter's body: words with a gold line under them open a company or a date. */
@Composable
private fun LetterText(parts: List<LetterPart>, onOpenName: (String) -> Unit, onOpenEvent: (String) -> Unit) {
    val p = LocalThesisPalette.current
    val styles = TextLinkStyles(SpanStyle(color = p.accent, textDecoration = TextDecoration.Underline))
    Text(
        buildAnnotatedString {
            parts.forEach { part ->
                val link = part.ticker?.let { t -> LinkAnnotation.Clickable("name:$t", styles) { onOpenName(t) } }
                    ?: part.eventId?.let { id -> LinkAnnotation.Clickable("date:$id", styles) { onOpenEvent(id) } }
                if (link == null) append(part.text) else withLink(link) { append(part.text) }
            }
        },
        style = ThesisType.lede.copy(lineHeight = ThesisType.lede.lineHeight * 1.1f),
        color = p.ink,
    )
}

// ---- Company cards

@Composable
private fun CardStack(
    cards: List<CompanyCard>,
    open: String?,
    reminders: Set<String>,
    onToggle: (String) -> Unit,
    onOpenName: (String) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
) {
    // Each card lies over the foot of the one before it.
    Column(verticalArrangement = Arrangement.spacedBy(-TodaySize.cardOverlap)) {
        cards.forEachIndexed { i, card ->
            CompanyCardView(
                card = card,
                colors = TodayColors.cards[i % TodayColors.cards.size],
                open = card.ticker == open,
                last = i == cards.lastIndex,
                reminded = card.reminder?.id in reminders,
                onToggle = { onToggle(card.ticker) },
                onOpenName = { onOpenName(card.ticker) },
                onSetReminder = onSetReminder,
                modifier = Modifier.zIndex(i.toFloat()),
            )
        }
    }
}

@Composable
private fun CompanyCardView(
    card: CompanyCard,
    colors: TodayFill,
    open: Boolean,
    last: Boolean,
    reminded: Boolean,
    onToggle: () -> Unit,
    onOpenName: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = TodaySize.card(last)
    val ink = colors.ink
    val reduced = LocalReducedMotion.current
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.fill)
            .border(ThesisSpace.border, colors.edge, shape)
            .then(if (last) Modifier else Modifier.padding(bottom = TodaySize.cardOverlap)),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button, onClick = onToggle)
                .semantics { stateDescription = if (open) "Expanded" else "Collapsed" }
                .heightIn(min = TodaySize.cardMin)
                .padding(horizontal = TodaySize.cardSide, vertical = ThesisSpace.m),
            horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(card.name, style = ThesisType.capped(ThesisType.kpiValue), color = ink)
                Text(
                    card.status,
                    style = ThesisType.bodySmall.copy(fontWeight = if (card.hasNews) FontWeight.SemiBold else FontWeight.Normal),
                    color = ink,
                )
            }
            if (card.count != null) {
                Column(Modifier.widthIn(max = TodaySize.cardCountMax), horizontalAlignment = Alignment.End) {
                    Text(card.count, style = ThesisType.capped(ThesisType.kpiValue), color = ink)
                    Text(card.countCaption.orEmpty(), style = ThesisType.caption, color = ink, textAlign = TextAlign.End)
                }
            }
        }
        AnimatedVisibility(
            open,
            enter = if (reduced) EnterTransition.None else expandVertically(ThesisMotion.enter()) + fadeIn(ThesisMotion.enter()),
            exit = if (reduced) ExitTransition.None else shrinkVertically(ThesisMotion.enter()) + fadeOut(ThesisMotion.enter()),
        ) {
            Column(
                Modifier.padding(horizontal = TodaySize.cardSide).padding(bottom = ThesisSpace.l),
                verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
            ) {
                Text(card.text, style = ThesisType.body, color = ink)
                if (card.salesTitle != null) SalesBars(card, colors)
                Text(card.next, style = ThesisType.body, color = ink)
                Row(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    PillButton(TodayPageCopy.open(card.name), ink, colors.fill, ink, Modifier.weight(1f), onClick = onOpenName)
                    card.reminder?.let { reminder ->
                        PillButton(
                            if (reminded) TodayPageCopy.REMINDED else TodayPageCopy.REMIND,
                            colors.fill, ink, ink, Modifier.weight(1f), checked = reminded,
                        ) { onSetReminder(reminder, !reminded) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SalesBars(card: CompanyCard, colors: TodayFill) {
    val max = card.sales.maxOf { it.value }
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        Text(card.salesTitle.orEmpty(), style = ThesisType.rowTitle, color = colors.ink)
        card.sales.forEachIndexed { i, bar ->
            Row(
                Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(bar.label, Modifier.weight(0.27f), style = ThesisType.bodySmall, color = colors.ink)
                Box(Modifier.weight(0.5f)) {
                    Box(
                        Modifier
                            .fillMaxWidth((bar.value / max).toFloat().coerceIn(0.02f, 1f))
                            .height(TodaySize.salesBar)
                            .clip(TodaySize.barEnd)
                            .background(if (i == card.sales.lastIndex) colors.ink else colors.half)
                    )
                }
                Text(bar.shown, Modifier.weight(0.23f), style = ThesisType.rowTitle, color = colors.ink, textAlign = TextAlign.End)
            }
        }
    }
}

// ---- Days

/** Ten weekdays in two rows. A day with something on it has the colour of its first event and opens it. */
@Composable
internal fun DayTiles(
    tiles: List<DayTile>,
    today: LocalDate,
    colors: (DayTile) -> TodayFill? = { it.lead?.let { event -> laneOf(event.kind).box } },
    picked: LocalDate? = null,
    tall: Boolean = false,
    quiet: Color = LocalThesisPalette.current.muted,
    now: Color = LocalThesisPalette.current.ink,
    line: Color = LocalThesisPalette.current.line2,
    onPick: (DayTile) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(TodaySize.tileGap)) {
        tiles.chunked(5).forEach { week ->
            Row(horizontalArrangement = Arrangement.spacedBy(TodaySize.tileGap)) {
                week.forEach { tile ->
                    val fill = colors(tile)
                    val ink = fill?.ink ?: if (tile.day == today) now else quiet
                    val day = TodayPageCopy.longDay(tile.day)
                    val spoken = if (tile.events.isEmpty()) TodayPageCopy.nothingOn(day) else TodayPageCopy.dayWith(day, tile.events.map { it.title })
                    Column(
                        Modifier
                            .weight(1f)
                            .clip(TodaySize.tile)
                            .then(if (fill != null) Modifier.background(fill.fill) else Modifier.border(ThesisSpace.border, line, TodaySize.tile))
                            .then(if (tile.events.isNotEmpty()) Modifier.clickable { onPick(tile) } else Modifier)
                            .clearAndSetSemantics {
                                contentDescription = spoken
                                if (tile.events.isEmpty()) {
                                    disabled()
                                } else {
                                    role = Role.Button
                                    if (picked != null) selected = tile.day == picked
                                    onClick { onPick(tile); true }
                                }
                            }
                            .heightIn(min = if (tall) TodaySize.tileMinTall else TodaySize.tileMin)
                            .padding(vertical = ThesisSpace.xs),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(
                            if (tile.day == today) TodayPageCopy.TODAY else TodayPageCopy.weekday(tile.day),
                            style = ThesisType.capped(ThesisType.caption),
                            color = ink,
                            softWrap = false,
                        )
                        Text(tile.day.dayOfMonth.toString(), style = ThesisType.capped(ThesisType.kpiValue), color = ink, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun TodaySkeleton(padding: PaddingValues) {
    ShimmerHost {
        Column(
            Modifier
                .padding(top = padding.calculateTopPadding() + ThesisSpace.headerTop)
                .padding(horizontal = ThesisSpace.xl)
                .semantics { contentDescription = TodayPageCopy.LOADING },
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.xl),
        ) {
            SkeletonText(ThesisType.body, widthFraction = 0.5f)
            SkeletonText(ThesisType.title, lines = 2)
            SkeletonText(ThesisType.lede, lines = 4)
            repeat(3) { SkeletonCard(bodyLines = 1) }
            LoadingHairline(active = true)
        }
    }
}
