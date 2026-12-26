package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.offset
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.StoryLook
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayStoryColors
import com.thesis.mobile.ui.theme.TodayStoryMotion
import com.thesis.mobile.ui.theme.TodayStorySize
import com.thesis.mobile.ui.theme.TodayStoryType
import com.thesis.mobile.ui.today.StoryCompany
import com.thesis.mobile.ui.today.StoryKind
import com.thesis.mobile.ui.today.StoryPage
import com.thesis.mobile.ui.today.questionFor
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/* One page of the story (its colour, words and drawing), and the bars above and below the pages. */

internal fun lookOf(page: StoryPage): StoryLook = page.hue?.let(TodayStoryColors::card) ?: when (page.kind) {
    StoryKind.Today -> TodayStoryColors.calm
    StoryKind.Companies -> TodayStoryColors.companies
    StoryKind.Date -> TodayStoryColors.date
    StoryKind.Ahead -> TodayStoryColors.ahead
    StoryKind.Done, StoryKind.End -> TodayStoryColors.done
    StoryKind.Company -> TodayStoryColors.companies
}

/**
 * How a page uses its window. [start], [end], [top] and [bottom] are kept free; [text] is the width of its words;
 * [beside] puts the drawing next to them, and in a [low] window everything is a little smaller.
 */
@Immutable
internal data class StoryRoom(val start: Dp, val end: Dp, val top: Dp, val bottom: Dp, val text: Dp, val beside: Boolean, val low: Boolean) {
    /** The same room, with nothing above [line]: the lower edge of the phone's clock and camera. */
    fun clearOf(line: Dp): StoryRoom = if (top >= line) this else copy(top = line)

    companion object {
        fun of(width: Dp, height: Dp, bars: PaddingValues, direction: LayoutDirection, fontScale: Float): StoryRoom {
            val start = bars.calculateStartPadding(direction) + TodayStorySize.side
            val end = bars.calculateEndPadding(direction) + TodayStorySize.side
            val beside = width >= TodayStorySize.wide && width > height
            val text = if (beside) width / 2 - start - ThesisSpace.l else width - start - end
            return StoryRoom(
                start, end, bars.calculateTopPadding(), bars.calculateBottomPadding(),
                text.coerceAtMost(ThesisSpace.contentMaxWidth), beside, low = height / fontScale < TodayStorySize.low,
            )
        }
    }
}

/**
 * [away] is how far the page is from its place, in pages (1 is just off to the right), read while drawing only;
 * [drawn] how far its drawing is. A page that is not [current] is not there for a screen reader.
 */
@Composable
internal fun StoryPageView(
    page: StoryPage,
    spokenPlace: String,
    current: Boolean,
    room: StoryRoom,
    insets: StoryInsets,
    away: () -> Float,
    drawn: () -> Float,
    headline: FocusRequester,
    reminded: Boolean,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenCompany: (String) -> Unit,
) {
    val look = lookOf(page)
    val artRoom = remember { ArtRoom() }
    Box(
        Modifier
            .fillMaxSize()
            .graphicsLayer {
                val a = abs(away()).coerceIn(0f, 1f)
                val s = 1f - (1f - TodayStoryMotion.AwayScale) * a
                scaleX = s
                scaleY = s
                clip = a > 0f
                if (a > 0f) shape = TodayStorySize.page(a)
            }
            .drawWithCache { look.brush(size).let { brush -> onDrawBehind { drawRect(brush) } } }
            .then(if (current) Modifier else Modifier.clearAndSetSemantics { }),
    ) {
        val scroll = rememberScrollState()
        Layout(
            content = {
                Column(verticalArrangement = Arrangement.spacedBy(if (room.low) ThesisSpace.xs else ThesisSpace.s)) {
                    Text(page.kicker, Modifier.semantics { contentDescription = spokenPlace }, style = ThesisType.body, color = TodayStoryColors.ink)
                    Text(
                        page.headline,
                        Modifier.focusRequester(headline).focusable().semantics { heading() },
                        style = fittingHeadline(page, room),
                        color = TodayStoryColors.ink,
                    )
                }
                StoryBody(page, look, reminded, onSetReminder, onOpenCompany)
                if (!room.beside) Picture(page, artRoom, away, drawn)
            },
            modifier = Modifier.between(insets).fillMaxSize().fadingEnds(scroll).verticalScroll(scroll),
        ) { measurables, constraints ->
            val width = constraints.maxWidth
            val view = constraints.minHeight
            val side = room.start.roundToPx()
            val above = (if (room.low) ThesisSpace.xs else TodayStorySize.barToPage).roundToPx()
            val gap = (if (room.low) ThesisSpace.s else TodayStorySize.artGap).roundToPx()
            val words = Constraints(maxWidth = room.text.roundToPx())
            val head = measurables[0].measure(words)
            val text = measurables[1].measure(words)
            val picture = measurables.getOrNull(2)
            val start = above + head.height + gap
            val says = page.spoken != null
            val need = (if (says) TodayStorySize.artSays else TodayStorySize.artMin).roundToPx()
            val free = view - start - text.height - gap
            // The words come first. A drawing without enough room gives way, or follows them when it says something.
            val fits = if (picture == null) free >= 0 else free >= need
            val textY = if (fits) view - text.height else start
            val end = textY + text.height
            val place = when {
                picture == null -> Rect.Zero
                fits -> Rect(0f, start.toFloat(), width.toFloat(), (textY - gap).toFloat())
                says -> Rect(0f, (end + gap).toFloat(), width.toFloat(), (end + gap + need).toFloat())
                else -> Rect.Zero
            }
            val height = max(view, max(end, place.bottom.roundToInt()))
            val bleed = TodayStorySize.depth.roundToPx()
            if (picture != null) artRoom.rect = if (place.isEmpty) Rect.Zero else place.translate(bleed.toFloat(), 0f)
            val drawing = picture?.measure(Constraints.fixed(width + 2 * bleed, height))
            layout(width, height) {
                drawing?.place(-bleed, 0)
                head.place(side, above)
                text.place(side, textY)
            }
        }
        if (room.beside) {
            Picture(
                page, artRoom, away, drawn,
                Modifier.layout { measurable, constraints ->
                    val bleed = TodayStorySize.depth.roundToPx()
                    val (width, height) = constraints.maxWidth to constraints.maxHeight
                    artRoom.rect = Rect(width / 2f + bleed, insets.top.toFloat(), width + bleed - (room.end - TodayStorySize.side).toPx(), height - (room.bottom + ThesisSpace.l).toPx())
                    val drawing = measurable.measure(Constraints.fixed(width + 2 * bleed, height))
                    layout(width, height) { drawing.place(-bleed, 0) }
                },
            )
        }
        Box(Modifier.matchParentSize().graphicsLayer { alpha = abs(away()).coerceIn(0f, 1f) * TodayStoryMotion.AwayDim }.background(TodayStoryColors.frame))
    }
}

/** The page's drawing. Its canvas is wider than the page, so its edge never shows while it travels further than the page. */
@Composable
private fun Picture(page: StoryPage, room: ArtRoom, away: () -> Float, drawn: () -> Float, modifier: Modifier = Modifier) = Spacer(
    modifier
        .graphicsLayer {
            // Kept as a picture: a finished drawing is not drawn again while its page moves.
            compositingStrategy = CompositingStrategy.Offscreen
            translationX = away().coerceIn(-1f, 1f) * TodayStorySize.depth.toPx()
        }
        .storyArt(page.art, room, drawn)
        .clearAndSetSemantics { page.spoken?.let { contentDescription = it } },
)

/** Words that go on above or below the edge fade into the page instead of being cut. */
private fun Modifier.fadingEnds(scroll: ScrollState): Modifier = this
    .graphicsLayer { compositingStrategy = if (scroll.maxValue > 0) CompositingStrategy.Offscreen else CompositingStrategy.Auto }
    .drawWithContent {
        drawContent()
        if (scroll.maxValue == 0) return@drawWithContent
        val fade = TodayStorySize.fade.toPx()
        val ink = TodayStoryColors.ink
        // Shorter as the end comes near, so the last line is whole when you get there.
        val above = scroll.value.toFloat().coerceAtMost(fade)
        val below = (scroll.maxValue - scroll.value).toFloat().coerceAtMost(fade)
        if (above > 0f) drawRect(Brush.verticalGradient(listOf(Color.Transparent, ink), 0f, above), Offset.Zero, Size(size.width, above), blendMode = BlendMode.DstIn)
        if (below > 0f) {
            val top = size.height - below
            drawRect(Brush.verticalGradient(listOf(ink, Color.Transparent), top, size.height), Offset(0f, top), Size(size.width, below), blendMode = BlendMode.DstIn)
        }
    }

/** The room between the bars. Read while measuring, so the bars can grow with their words. */
private fun Modifier.between(insets: StoryInsets): Modifier = layout { measurable, constraints ->
    val taken = insets.top + insets.bottom
    val placeable = measurable.measure(constraints.offset(vertical = -taken))
    layout(placeable.width, placeable.height + taken) { placeable.place(0, insets.top) }
}

/** A headline this much smaller looks the same, and may save a line that would hold a single word. */
private val Tighter = floatArrayOf(0.98f, 0.96f, 0.94f)

/** The headline's style, smaller when its longest word would not fit: a name is never broken in two. */
@Composable
private fun fittingHeadline(page: StoryPage, room: StoryRoom): TextStyle {
    val text = page.headline
    val style = ThesisType.capped(
        when {
            room.low -> TodayStoryType.headlineLow
            page.kind == StoryKind.Company -> TodayStoryType.headlineSentence
            else -> TodayStoryType.headline
        },
    )
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    return remember(text, room.text, style, density) {
        val longest = measurer.measure(text, style).multiParagraph.minIntrinsicWidth
        // A hair less than the room, or rounding would still break the word.
        val width = with(density) { room.text.toPx() } * 0.98f
        val fitting = if (longest <= width) style else TodayStoryType.scaled(style, width / longest)
        fun lines(by: Float) = measurer.measure(text, TodayStoryType.scaled(fitting, by), constraints = Constraints(maxWidth = width.roundToInt())).lineCount
        val lines = lines(1f)
        TodayStoryType.scaled(fitting, Tighter.firstOrNull { lines(it) < lines } ?: 1f)
    }
}

@Composable
private fun StoryBody(
    page: StoryPage,
    look: StoryLook,
    reminded: Boolean,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onOpenCompany: (String) -> Unit,
) {
    val ink = TodayStoryColors.ink
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
        page.moment?.let { Text(it, style = ThesisType.rowTitle, color = ink) }
        if (page.text.isNotEmpty()) Text(TodayPageCopy.held(page.text), style = TodayStoryType.text, color = ink)
        page.reminder?.let { reminder ->
            PillButton(
                if (reminded) TodayPageCopy.REMINDED else TodayPageCopy.REMIND,
                fill = if (reminded) ink else Color.Transparent,
                ink = if (reminded) look.top else ink,
                border = ink,
                Modifier.padding(top = ThesisSpace.s),
                checked = reminded,
            ) { onSetReminder(reminder, !reminded) }
        }
        page.company?.let { StoryCompanyPart(it, onOpenCompany) }
    }
}

/** Under a company's story: who wrote it and from what, and the way to the company. */
@Composable
private fun StoryCompanyPart(company: StoryCompany, onOpen: (String) -> Unit) {
    val uri = LocalUriHandler.current
    val quiet = TodayStoryColors.line
    Column(Modifier.padding(top = ThesisSpace.xs)) {
        Text(CompanyStoryCopy.BY_AI, style = ThesisType.bodySmall, color = quiet)
        company.source?.let { source ->
            val text = CompanyStoryCopy.source(source.title, source.date)
            if (source.url == null) {
                Text(text, style = ThesisType.bodySmall, color = quiet)
            } else {
                val touch = remember { MutableInteractionSource() }
                Box(
                    Modifier
                        .thesisPress(touch)
                        .clickable(touch, indication = null, role = Role.Button) { runCatching { uri.openUri(source.url) } }
                        .heightIn(min = ThesisSpace.touchMin),
                    contentAlignment = Alignment.CenterStart,
                ) { Text(text, style = ThesisType.bodySmall, color = quiet, textDecoration = TextDecoration.Underline) }
            }
        }
        PillButton(
            TodayPageCopy.open(company.name), Color.Transparent, TodayStoryColors.ink, TodayStoryColors.ink,
            Modifier.padding(top = ThesisSpace.s),
        ) { onOpen(company.ticker) }
    }
}

/** The dashes, one for each page, that fill as you swipe, and the way out. Many pages have a count and one line instead. */
@Composable
internal fun StoryBar(count: Int, at: Int, position: () -> Float, room: StoryRoom, onClose: () -> Unit) {
    val ink = TodayStoryColors.ink
    Row(
        // The cross stands on the page's edge; the free room around it reaches further.
        Modifier.fillMaxWidth().padding(start = room.start, end = room.end - ThesisSpace.l, top = room.top + TodayStorySize.barTop),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val many = count > TodayStorySize.MOST_DASHES
        if (many) Text(
            CompanyStoryCopy.place(at + 1, count),
            // The words above the headline say it for a screen reader.
            Modifier.padding(end = ThesisSpace.m).clearAndSetSemantics { },
            style = ThesisType.capped(ThesisType.bodySmall),
            color = ink,
        )
        Spacer(
            Modifier.weight(1f).drawBehind {
                if (many) {
                    val high = TodayStorySize.dash.toPx()
                    val start = Offset(0f, (size.height - high) / 2)
                    val round = CornerRadius(high / 2)
                    drawRoundRect(ink, start, Size(size.width, high), round, alpha = 0.32f)
                    drawRoundRect(ink, start, Size(max(high, size.width * ((position() + 1f) / count).coerceIn(0f, 1f)), high), round)
                    return@drawBehind
                }
                if (count == 0) return@drawBehind
                val gap = TodayStorySize.dashGap.toPx()
                val high = TodayStorySize.dash.toPx()
                val wide = (size.width - gap * (count - 1)) / count
                val round = CornerRadius(high / 2)
                val now = position()
                for (i in 0 until count) {
                    val start = Offset(i * (wide + gap), (size.height - high) / 2)
                    drawRoundRect(ink, start, Size(wide, high), round, alpha = 0.32f)
                    val full = (now - i + 1f).coerceIn(0f, 1f)
                    if (full > 0f) drawRoundRect(ink, start, Size(max(high, wide * full), high), round)
                }
            },
        )
        ThesisIconButton(ThesisIcons.Close, contentDescription = TodayPageCopy.CLOSE, onClick = onClose, tint = ink)
    }
}

/** Back, which comes in with the first swipe, and the question that leads on. Both follow the finger. */
@Composable
internal fun StoryButtons(pages: List<StoryPage>, at: Int, position: () -> Float, room: StoryRoom, onBack: () -> Unit, onNext: () -> Unit) {
    val hasBack by remember(position) { derivedStateOf { position() > 0.01f } }
    Row(
        Modifier.fillMaxWidth().padding(
            start = room.start,
            end = if (room.beside) ThesisSpace.l else room.end,
            top = if (room.low) ThesisSpace.m else TodayStorySize.pageToButtons,
            bottom = room.bottom + if (room.low) ThesisSpace.xs else TodayStorySize.barToPage,
        ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (hasBack) {
            Box(
                Modifier.layout { measurable, constraints ->
                    val back = measurable.measure(constraints)
                    val part = position().coerceIn(0f, 1f)
                    layout(((back.width + ThesisSpace.s.roundToPx()) * part).roundToInt(), back.height) {
                        // It shows once the other button has made way for it.
                        back.placeWithLayer(0, 0) { alpha = ((part - 0.5f) * 2f).coerceIn(0f, 1f) }
                    }
                },
            ) { StoryBack(onBack) }
        }
        StoryNext(pages, at, onNext, Modifier.weight(1f))
    }
}

@Composable
private fun StoryBack(onBack: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val ink = TodayStoryColors.ink
    // Large words leave no room for two: then the arrow stands for "Back".
    val short = LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE
    Box(
        Modifier
            .thesisPress(source, scale = true, shape = ThesisShape.pill)
            .clip(ThesisShape.pill)
            .border(ThesisSpace.borderStrong, ink, ThesisShape.pill)
            .clickable(source, indication = null, role = Role.Button, onClick = onBack)
            .then(if (short) Modifier.size(TodayStorySize.button) else Modifier.heightIn(min = TodayStorySize.button).padding(horizontal = ThesisSpace.xl)),
        contentAlignment = Alignment.Center,
    ) {
        if (short) Icon(ThesisIcons.Back, contentDescription = TodayStoryCopy.BACK, tint = ink)
        else Text(TodayStoryCopy.BACK, style = TodayStoryType.button, color = ink)
    }
}

/** The filled button. All its questions lie in it, the one in turn visible: its height never jumps from page to page. */
@Composable
private fun StoryNext(pages: List<StoryPage>, at: Int, onNext: () -> Unit, modifier: Modifier) {
    StoryButtonBox(onNext, modifier) {
        val questions = remember(pages) { pages.indices.map { questionFor(pages.getOrNull(it + 1)) } }
        // Of many pages only the near ones, and each question once for the height.
        pages.indices.filter { abs(it - at) <= 1 || questions.indexOf(questions[it]) == it }.forEach { i ->
            key(i) {
                // It changes by itself halfway: tied to the finger, two questions would lie over each other in a held swipe.
                val shown = animateFloatAsState(if (i == at) 1f else 0f, ThesisMotion.timed(LocalReducedMotion.current, ThesisMotion.Quick), label = "question")
                Text(
                    questions[i],
                    Modifier
                        .graphicsLayer { alpha = shown.value }
                        .then(if (i == at) Modifier else Modifier.clearAndSetSemantics { }),
                    style = TodayStoryType.button,
                    color = lookOf(pages[i]).top,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
internal fun StoryButton(text: String, ink: Color, onClick: () -> Unit, modifier: Modifier = Modifier) =
    StoryButtonBox(onClick, modifier.fillMaxWidth()) { Text(text, style = TodayStoryType.button, color = ink, textAlign = TextAlign.Center) }

@Composable
private fun StoryButtonBox(onClick: () -> Unit, modifier: Modifier, content: @Composable () -> Unit) {
    val source = remember { MutableInteractionSource() }
    Box(
        modifier
            .thesisPress(source, scale = true, shape = TodayStorySize.buttonShape)
            .clip(TodayStorySize.buttonShape)
            .background(TodayStoryColors.ink)
            .clickable(source, indication = null, role = Role.Button, onClick = onClick)
            .heightIn(min = TodayStorySize.button)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        contentAlignment = Alignment.Center,
    ) { content() }
}
