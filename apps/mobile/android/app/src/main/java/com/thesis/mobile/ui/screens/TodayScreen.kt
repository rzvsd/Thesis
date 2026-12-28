package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Icon
import com.thesis.mobile.ui.icons.ThesisIcons
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.Dp
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LoadingHairline
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.SkeletonBlock
import com.thesis.mobile.ui.components.SkeletonText
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisRefreshBox
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.motion.ShimmerHost
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.shell.exceptTop
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.theme.TodayFill
import com.thesis.mobile.ui.theme.TodayPageTokens
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.LetterPart
import com.thesis.mobile.ui.today.LocalTodayClock
import com.thesis.mobile.ui.today.NewerReport
import com.thesis.mobile.ui.today.StoriesInvite
import com.thesis.mobile.ui.today.TodayGuess
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.TodayPage
import com.thesis.mobile.ui.today.invite
import java.time.Instant
import java.time.LocalDate
import kotlinx.coroutines.launch

/*
 * Today (DECISIONS D9): a short letter with tappable words, the coming dates as a landscape to drag through, the followed
 * companies as share certificates, and the busiest days ahead. The full calendar and the one-minute story are their own
 * pages.
 */

/** Cards on the page; the rest are one tap away in Companies. */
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
    /** With the place of its button in the window: the story opens out of it. */
    onOpenStory: (Rect?) -> Unit,
    onOpenPulse: () -> Unit,
    onOpenWeek: () -> Unit,
    onOpenPressure: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    /** The latest level of market pressure in words ("Normal"); null until it is loaded. */
    pressure: String? = null,
    memory: TodayMemory = TodayMemory(),
    onGuess: (TodayGuess) -> Unit = {},
    onSalesSeen: (String, LocalDate) -> Unit = { _, _ -> },
    /** The weekly company stories; null until they are loaded, or when the server does not have them. */
    stories: StoriesView? = null,
    storiesSeen: Set<String> = emptySet(),
    onOpenStories: (Rect?) -> Unit = {},
    /** Companies whose newest report is newer than the person's last Deep Dive on them. */
    newerReports: List<NewerReport> = emptyList(),
) {
    val page = rememberTodayPage(view, memory)
    val clock = LocalTodayClock.current
    val (open, setOpen) = rememberOpenDate()
    // Left open over midnight, or opened in the morning on yesterday's copy: ask once for the new day.
    val stale = view != null && page != null && (view.asOf?.atZone(clock.zone)?.toLocalDate() ?: LocalDate.MIN) < page.today
    LaunchedEffect(page?.today, stale) { if (stale) onRefresh() }

    val invite = remember(stories, storiesSeen, page?.today) { page?.let { stories?.invite(storiesSeen, it.today) } }

    Box(Modifier.fillMaxSize().padding(padding.exceptTop())) {
        val top = padding.calculateTopPadding()
        when {
            page != null && view != null -> ThesisRefreshBox(refreshing = refreshing, onRefresh = onRefresh, indicatorTop = top) {
                TodayList(
                    page, view, failed, reminders, newerReports, top, onOpenName, onOpenNames, onAddName, onOpenStory, invite, onOpenStories,
                    onSetReminder, onGuess, onSalesSeen, setOpen,
                ) {
                    EndPart(page) {
                        WayOn(TodayPageCopy.OPEN_CALENDAR, onOpenCalendar)
                        WayOn(TodayPageCopy.MARKETS, onOpenPulse, TodayPageCopy.MARKETS_HOW)
                        WayOn(Words.YOUR_WEEK, onOpenWeek, TodayPageCopy.WEEK_HOW)
                        WayOn(Words.MARKET_PRESSURE, onOpenPressure, TodayPageCopy.pressureHow(pressure))
                    }
                }
            }
            failed && !refreshing -> Box(Modifier.padding(top = top).padding(ThesisSpace.gutter)) {
                ErrorState(TodayPageCopy.LOAD_FAILED, cause = TodayPageCopy.LOAD_FAILED_HOW, onRetry = onRefresh)
            }
            else -> TodaySkeleton(top)
        }
    }
    if (page != null) TodayDateSheet(page, open, reminders, setOpen, onSetReminder, onOpenName)
}

private enum class PagePart { Letter, Companies, Busy, End }

@Composable
private fun TodayList(
    page: TodayPage,
    view: TodayView,
    failed: Boolean,
    reminders: Set<String>,
    newerReports: List<NewerReport>,
    top: Dp,
    onOpenName: (String) -> Unit,
    onOpenNames: () -> Unit,
    onAddName: () -> Unit,
    onOpenStory: (Rect?) -> Unit,
    invite: StoriesInvite?,
    onOpenStories: (Rect?) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    onSalesSeen: (String, LocalDate) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
    end: @Composable () -> Unit,
) {
    val reduced = LocalReducedMotion.current
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val land = rememberTodayLandState()
    val engraving = rememberCardEngraving(beadFlies = !reduced)
    val all = remember(page) { page.cards() }
    val cards = remember(all) { all.take(MAX_CARDS) }
    val busy = remember(page) { page.busyWeek() }
    var openCard by rememberSaveable { mutableStateOf<String?>(null) }
    var asked by remember { mutableIntStateOf(0) }
    val density = LocalDensity.current
    val topPx = with(density) { top.toPx() }
    val liftOver = with(density) { TodayPageTokens.liftOver.toPx() }
    val lift: () -> Float = remember(list, liftOver) {
        { if (list.firstVisibleItemIndex > 0) 1f else (list.firstVisibleItemScrollOffset / liftOver).coerceAtMost(1f) }
    }
    suspend fun show(part: PagePart) = if (reduced) list.scrollToItem(part.ordinal) else list.animateScrollToItem(part.ordinal)
    PrepareSeals(cards)

    Box {
        LazyColumn(
            Modifier.fillMaxSize(),
            state = list,
            contentPadding = PaddingValues(top = top + ThesisSpace.headerTop, bottom = ThesisSpace.x4),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            item(key = PagePart.Letter) {
                TodayLetterPart(page, if (failed) view.asOf else null, newerReports, onOpenName, onOpenStory, invite, onOpenStories, onOpenDate, onAddName) { ticker ->
                    if (cards.none { it.ticker == ticker }) {
                        onOpenName(ticker)
                    } else {
                        scope.launch {
                            // An opened card brings itself into view, but only once it is there.
                            if (list.layoutInfo.visibleItemsInfo.none { it.key == PagePart.Companies }) show(PagePart.Companies)
                            if (openCard == ticker) asked++ else openCard = ticker
                        }
                    }
                }
                TodayLandscape(page, land, reminders, onSetReminder, onOpenDate, column(), lift)
            }
            item(key = PagePart.Companies) {
                if (cards.isNotEmpty()) {
                    CompaniesPart(
                        cards, all.size, openCard, asked, reminders, engraving, top,
                        onToggle = { openCard = if (openCard == it) null else it },
                        onOpenName, onOpenNames, onSetReminder, onGuess, onSalesSeen,
                    )
                }
            }
            item(key = PagePart.Busy) {
                if (busy != null) {
                    BusyDays(
                        busy,
                        onShow = {
                            scope.launch {
                                show(PagePart.Letter)
                                land.travelTo(busy.first)
                            }
                        },
                        column().padding(horizontal = ThesisSpace.xl).padding(top = ThesisSpace.x4),
                    )
                }
            }
            item(key = PagePart.End) { end() }
        }
        if (engraving.beadFlies) FlyingBead(land, engraving, topPx)
    }
}

/** A part of the page: the full width, but on a wide screen no wider than a page that reads well. */
private fun column(): Modifier = Modifier.widthIn(max = ThesisSpace.contentMaxWidth).fillMaxWidth()

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TodayLetterPart(
    page: TodayPage,
    olderFrom: Instant?,
    newerReports: List<NewerReport>,
    onOpenName: (String) -> Unit,
    onOpenStory: (Rect?) -> Unit,
    invite: StoriesInvite?,
    onOpenStories: (Rect?) -> Unit,
    onOpenDate: (OpenDate) -> Unit,
    onAddName: () -> Unit,
    onOpenCompany: (String) -> Unit,
) {
    val p = LocalThesisPalette.current
    val fmt = LocalFmt.current
    val letter = remember(page) { page.letter() }
    BoxWithConstraints(column()) {
        val headline = ThesisType.capped(TodayPageTokens.headline(maxWidth))
        Column(Modifier.padding(horizontal = ThesisSpace.xl)) {
            // Side by side, or one under the other when the words are large.
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(TodayPageCopy.longDay(page.today), Modifier.padding(end = ThesisSpace.m), style = ThesisType.bodySmall, color = p.ink2)
                Text(page.market(), style = ThesisType.bodySmall, color = p.ink2)
            }
            RisingText(letter.headline, headline, p.ink, Modifier.padding(top = ThesisSpace.l).semantics { heading() })
            if (olderFrom != null) {
                InlineBanner(TodayPageCopy.older(fmt.stamp(olderFrom)), Modifier.padding(top = ThesisSpace.m), tone = BannerTone.Neutral)
            }
            LetterText(letter.body, Modifier.padding(top = ThesisSpace.m), onOpenCompany) { id -> onOpenDate(OpenDate(id, null)) }
            newerReports.forEach { NewerReportLine(it, Modifier.padding(top = ThesisSpace.l)) { onOpenName(it.ticker) } }
            val isNew = page.view.companies.isEmpty()
            if (isNew) PrimaryButton(TodayPageCopy.ADD_COMPANY, onAddName, Modifier.fillMaxWidth().padding(top = ThesisSpace.l))
            StoryButton(TodayPageCopy.STORY, onOpenStory, isQuiet = isNew, Modifier.padding(top = if (isNew) ThesisSpace.m else ThesisSpace.l), marks = TodayPageTokens.MARKS)
            when (invite) {
                is StoriesInvite.Open -> StoryButton(
                    CompanyStoryCopy.BUTTON, onOpenStories, isQuiet = true, Modifier.padding(top = ThesisSpace.m),
                    note = CompanyStoryCopy.fresh(invite.fresh).takeIf { invite.fresh > 0 },
                )
                is StoriesInvite.Soon -> Text(
                    TodayPageCopy.held(CompanyStoryCopy.firstOn(invite.day)),
                    Modifier.padding(top = ThesisSpace.m), style = ThesisType.bodySmall, color = p.ink2,
                )
                null -> Unit
            }
        }
    }
}

/** A newer report than your last Deep Dive is about; its company page says what changed. */
@Composable
private fun NewerReportLine(newer: NewerReport, modifier: Modifier, onOpen: () -> Unit) {
    val p = LocalThesisPalette.current
    val source = remember { MutableInteractionSource() }
    Row(
        modifier
            .fillMaxWidth()
            .thesisPress(source, scale = true, shape = ThesisShape.card)
            .clip(ThesisShape.card)
            .background(p.surface)
            .border(ThesisSpace.border, p.accent, ThesisShape.card)
            .clickable(source, indication = null, role = Role.Button, onClick = onOpen)
            .padding(ThesisSpace.l),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
            Text(newer.title, style = ThesisType.rowTitle, color = p.ink)
            Text(newer.says, style = ThesisType.bodySmall, color = p.ink2)
        }
        Icon(ThesisIcons.Small.Forward, contentDescription = null, tint = p.accent)
    }
}

/** The letter's body: words with a gold line under them open a company or a date. */
@Composable
private fun LetterText(parts: List<LetterPart>, modifier: Modifier, onOpenCompany: (String) -> Unit, onOpenEvent: (String) -> Unit) {
    val p = LocalThesisPalette.current
    val styles = TextLinkStyles(SpanStyle(color = p.accent, textDecoration = TextDecoration.Underline))
    Text(
        buildAnnotatedString {
            parts.forEach { part ->
                val link = part.ticker?.let { t -> LinkAnnotation.Clickable("name:$t", styles) { onOpenCompany(t) } }
                    ?: part.eventId?.let { id -> LinkAnnotation.Clickable("date:$id", styles) { onOpenEvent(id) } }
                if (link == null) append(TodayPageCopy.held(part.text)) else withLink(link) { append(part.text) }
            }
        },
        modifier,
        style = TodayPageTokens.sentence,
        color = p.ink2,
    )
}

/**
 * Opens a story out of itself: the one-minute one, whose five pages are the five [marks], or the week's with how many
 * are new in its [note]. [isQuiet]: another button comes first.
 */
@Composable
private fun StoryButton(text: String, onOpen: (Rect?) -> Unit, isQuiet: Boolean, modifier: Modifier, marks: Int = 0, note: String? = null) {
    val p = LocalThesisPalette.current
    val look = if (isQuiet) TodayFill(Color.Transparent, p.accent) else TodayColors.story(p)
    val t = TodayPageTokens
    val source = remember { MutableInteractionSource() }
    val place = remember { arrayOfNulls<LayoutCoordinates>(1) }
    Row(
        modifier
            .onGloballyPositioned { place[0] = it }
            .thesisPress(source, scale = true, shape = ThesisShape.pill, tint = if (isQuiet) Color.Unspecified else ThesisMotion.pressTintOnInk(p))
            .clip(ThesisShape.pill)
            .background(look.fill)
            .then(if (isQuiet) Modifier.border(ThesisSpace.border, p.accent, ThesisShape.pill) else Modifier)
            .clickable(source, indication = null, role = Role.Button) { onOpen(place[0]?.takeIf { it.isAttached }?.boundsInWindow()) }
            .heightIn(min = ThesisSpace.touchMin)
            .padding(horizontal = t.storySide, vertical = ThesisSpace.s),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Large words need the room.
        if (marks > 0 && LocalDensity.current.fontScale <= ThesisType.MAX_DISPLAY_SCALE) Spacer(
            Modifier.size((t.markWidth + t.markGap) * marks - t.markGap, t.markHeight).drawBehind {
                repeat(marks) { i ->
                    drawRoundRect(
                        look.ink, Offset((t.markWidth + t.markGap).toPx() * i, 0f), Size(t.markWidth.toPx(), size.height),
                        CornerRadius(size.height / 2f), alpha = if (i == 0) 1f else t.MARK_REST,
                    )
                }
            },
        )
        Text(text, Modifier.weight(1f, fill = false), style = ThesisType.rowTitle, color = look.ink)
        if (note != null) Text(note, style = ThesisType.bodySmall, color = p.ink2)
    }
}

@Composable
private fun CompaniesPart(
    cards: List<CompanyCard>,
    followed: Int,
    open: String?,
    asked: Int,
    reminders: Set<String>,
    engraving: CardEngraving,
    top: Dp,
    onToggle: (String) -> Unit,
    onOpenName: (String) -> Unit,
    onOpenNames: () -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    onSalesSeen: (String, LocalDate) -> Unit,
) {
    val p = LocalThesisPalette.current
    // How far the stack has come up the window; it moves the light on the seals while the page scrolls.
    var seen by remember { mutableFloatStateOf(TodayCardTokens.LIGHT_REST) }
    Column(column().padding(horizontal = ThesisSpace.m).padding(top = ThesisSpace.xxl)) {
        Column(Modifier.padding(horizontal = ThesisSpace.s)) {
            Text(TodayPageCopy.COMPANIES, Modifier.semantics { heading() }, style = ThesisType.capped(TodayPageTokens.section), color = p.ink)
            Text(TodayCardCopy.HOW, Modifier.padding(top = ThesisSpace.xs, bottom = ThesisSpace.l), style = ThesisType.bodySmall, color = p.ink2)
        }
        CompanyCards(
            cards, open, reminders, onToggle, onOpenName, onSetReminder, onGuess, onSalesSeen,
            Modifier.onGloballyPositioned { at ->
                val window = at.findRootCoordinates().size.height
                if (window > 0) seen = 1f - at.positionInRoot().y / window
            },
            light = { seen },
            engraving = engraving,
            clearTop = top,
            asked = asked,
        )
        if (followed > cards.size) {
            TextAction(TodayPageCopy.seeAll(followed), onOpenNames, Modifier.padding(horizontal = ThesisSpace.s), trailing = true)
        }
    }
}

/** The ways on ([doors]), and then the page says that it is over. */
@Composable
private fun EndPart(page: TodayPage, doors: @Composable () -> Unit) {
    val p = LocalThesisPalette.current
    Column(
        column().padding(horizontal = ThesisSpace.xl).padding(top = ThesisSpace.x3),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        ThesisDivider()
        doors()
        Spacer(
            Modifier
                .padding(top = ThesisSpace.x4, bottom = ThesisSpace.s)
                .size(TodayPageTokens.endSeal)
                // Kept as a picture: its many fine lines are not drawn again while the page scrolls.
                .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                .drawBehind { drawSeal(PageSeal, center, size.width, p.accent) },
        )
        Text(TodayPageCopy.held(page.ending()), style = ThesisType.heroLine, color = p.ink2, textAlign = TextAlign.Center)
    }
}

/** One way on, closed by its line; [how] says in one line what is behind it. */
@Composable
private fun WayOn(text: String, onClick: () -> Unit, how: String? = null) {
    val p = LocalThesisPalette.current
    val t = TodayPageTokens
    val source = remember { MutableInteractionSource() }
    Row(
        Modifier
            .fillMaxWidth()
            .thesisPress(source)
            .clickable(source, indication = null, role = Role.Button, onClick = onClick)
            .heightIn(min = ThesisSpace.rowMinComfortable)
            .padding(vertical = ThesisSpace.s),
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(text, style = ThesisType.rowTitle, color = p.ink)
            if (how != null) Text(how, style = ThesisType.bodySmall, color = p.ink2)
        }
        Spacer(
            Modifier.padding(end = ThesisSpace.xs).size(t.chevron / 2, t.chevron).drawBehind {
                val line = t.chevronLine.toPx()
                drawLine(p.ink2, Offset.Zero, Offset(size.width, size.height / 2f), line, StrokeCap.Round)
                drawLine(p.ink2, Offset(size.width, size.height / 2f), Offset(0f, size.height), line, StrokeCap.Round)
            },
        )
    }
    ThesisDivider()
}

@Composable
private fun TodaySkeleton(top: Dp) {
    ShimmerHost {
        Column(
            Modifier
                .padding(top = top + ThesisSpace.headerTop)
                .padding(horizontal = ThesisSpace.xl)
                .semantics { contentDescription = TodayPageCopy.LOADING },
        ) {
            SkeletonText(ThesisType.bodySmall, widthFraction = 0.5f)
            SkeletonText(ThesisType.display, Modifier.padding(top = ThesisSpace.l), lines = 2)
            SkeletonText(TodayPageTokens.sentence, Modifier.padding(top = ThesisSpace.m), lines = 3)
            SkeletonBlock(Modifier.padding(top = ThesisSpace.x3).fillMaxWidth().height(LandSize.minHeight))
            SkeletonText(ThesisType.headline, Modifier.padding(top = ThesisSpace.xxl), widthFraction = 0.6f)
            LoadingHairline(active = true, Modifier.padding(top = ThesisSpace.xl))
        }
    }
}
