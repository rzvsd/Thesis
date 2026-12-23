package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.offset
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.StoryLook
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayStoryColors
import com.thesis.mobile.ui.theme.TodayStoryMotion
import com.thesis.mobile.ui.theme.TodayStorySize
import com.thesis.mobile.ui.theme.TodayStoryType
import com.thesis.mobile.ui.today.StoryKind
import com.thesis.mobile.ui.today.StoryPage
import com.thesis.mobile.ui.today.questionFor
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/* One page of the story (its colour, words and drawing), and the bars above and below the pages. */

internal fun lookOf(page: StoryPage): StoryLook = page.hue?.let(TodayStoryColors::card) ?: when (page.kind) {
    StoryKind.Today -> TodayStoryColors.calm
    StoryKind.Companies -> TodayStoryColors.companies
    StoryKind.Date -> TodayStoryColors.date
    StoryKind.Ahead -> TodayStoryColors.ahead
    StoryKind.Done -> TodayStoryColors.done
}

/** How the words of a page are laid out in the window: [text] is their width; [beside] puts the drawing next to them. */
@Immutable
internal data class StoryRoom(val text: Dp, val beside: Boolean) {
    companion object {
        fun of(width: Dp, height: Dp): StoryRoom {
            val beside = width >= TodayStorySize.wide && width > height
            val room = (if (beside) width / 2 else width) - TodayStorySize.side * 2
            return StoryRoom(room.coerceAtMost(ThesisSpace.contentMaxWidth), beside)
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
        Layout(
            content = {
                Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    Text(page.kicker, Modifier.semantics { contentDescription = spokenPlace }, style = ThesisType.body, color = TodayStoryColors.ink)
                    Text(
                        page.headline,
                        Modifier.focusRequester(headline).focusable().semantics { heading() },
                        style = fittingHeadline(page.headline, room.text),
                        color = TodayStoryColors.ink,
                    )
                }
                StoryBody(page, look, reminded, onSetReminder)
                Spacer(
                    Modifier
                        .graphicsLayer {
                            // Kept as a picture: a finished drawing is not drawn again while its page moves.
                            compositingStrategy = CompositingStrategy.Offscreen
                            translationX = away().coerceIn(-1f, 1f) * TodayStorySize.depth.toPx()
                        }
                        .storyArt(page.art, artRoom, drawn)
                        .clearAndSetSemantics { page.spoken?.let { contentDescription = it } },
                )
            },
            modifier = Modifier.between(insets).fillMaxSize().verticalScroll(rememberScrollState()),
        ) { (top, body, art), constraints ->
            val width = constraints.maxWidth
            val view = constraints.minHeight
            val side = TodayStorySize.side.roundToPx()
            val above = TodayStorySize.barToPage.roundToPx()
            val gap = TodayStorySize.artGap.roundToPx()
            val bleed = TodayStorySize.depth.roundToPx()
            val words = Constraints(maxWidth = min(room.text.roundToPx(), width - 2 * side))
            val head = top.measure(words)
            val text = body.measure(words)
            val says = page.spoken != null
            val need = (if (says) TodayStorySize.artSays else TodayStorySize.artMin).roundToPx()
            val free = view - above - head.height - text.height - 2 * gap
            val height: Int
            val textY: Int
            // The drawing's own part of the page, if it gets one.
            val place: Rect
            if (room.beside) {
                height = max(view, above + head.height + gap + text.height)
                textY = if (height > view) above + head.height + gap else height - text.height
                place = Rect(width / 2f, 0f, width.toFloat(), view.toFloat())
            } else if (free >= need) {
                height = view
                textY = view - text.height
                place = Rect(0f, (above + head.height + gap).toFloat(), width.toFloat(), (view - text.height - gap).toFloat())
            } else {
                // Not enough room for both: the words come first. A drawing that says something follows them.
                textY = above + head.height + gap
                val end = textY + text.height
                height = max(view, if (says) end + gap + need else end)
                place = if (says) Rect(0f, (end + gap).toFloat(), width.toFloat(), (end + gap + need).toFloat()) else Rect.Zero
            }
            // The canvas is wider than the page, so its edge never shows while it travels.
            artRoom.rect = if (place.isEmpty) Rect.Zero else place.translate(bleed.toFloat(), 0f)
            val picture = art.measure(Constraints.fixed(width + 2 * bleed, height))
            layout(width, height) {
                picture.place(-bleed, 0)
                head.place(side, above)
                text.place(side, textY)
            }
        }
        Box(Modifier.matchParentSize().graphicsLayer { alpha = abs(away()).coerceIn(0f, 1f) * TodayStoryMotion.AwayDim }.background(TodayStoryColors.frame))
    }
}

/** The room between the bars. Read while measuring, so the bars can grow with their words. */
private fun Modifier.between(insets: StoryInsets): Modifier = layout { measurable, constraints ->
    val taken = insets.top + insets.bottom
    val placeable = measurable.measure(constraints.offset(vertical = -taken))
    layout(placeable.width, placeable.height + taken) { placeable.place(0, insets.top) }
}

/** The headline's style, smaller when its longest word would not fit: a name is never broken in two. */
@Composable
private fun fittingHeadline(text: String, width: Dp): TextStyle {
    val style = ThesisType.capped(TodayStoryType.headline)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    return remember(text, width, style, density) {
        val longest = measurer.measure(text, style).multiParagraph.minIntrinsicWidth
        val room = with(density) { width.toPx() }
        if (longest <= room) style else TodayStoryType.scaled(style, room / longest)
    }
}

@Composable
private fun StoryBody(page: StoryPage, look: StoryLook, reminded: Boolean, onSetReminder: (TodayReminder, Boolean) -> Unit) {
    val ink = TodayStoryColors.ink
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
        page.moment?.let { Text(it, style = ThesisType.rowTitle, color = ink) }
        if (page.text.isNotEmpty()) Text(page.text, style = TodayStoryType.text, color = ink)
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
    }
}

/** The dashes, one for each page, that fill as you swipe, and the way out. */
@Composable
internal fun StoryBar(count: Int, position: () -> Float, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val ink = TodayStoryColors.ink
    Row(
        modifier.fillMaxWidth().padding(start = TodayStorySize.side, end = ThesisSpace.m, top = TodayStorySize.barTop),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Spacer(
            Modifier.weight(1f).drawBehind {
                if (count == 0) return@drawBehind
                val gap = TodayStorySize.dashGap.toPx()
                val high = TodayStorySize.dash.toPx()
                val wide = (size.width - gap * (count - 1)) / count
                val round = CornerRadius(high / 2)
                val at = position()
                for (i in 0 until count) {
                    val start = Offset(i * (wide + gap), (size.height - high) / 2)
                    drawRoundRect(ink, start, Size(wide, high), round, alpha = 0.32f)
                    val full = (at - i + 1f).coerceIn(0f, 1f)
                    if (full > 0f) drawRoundRect(ink, start, Size(max(high, wide * full), high), round)
                }
            },
        )
        ThesisIconButton(ThesisIcons.Close, contentDescription = TodayPageCopy.CLOSE, onClick = onClose, tint = ink)
    }
}

/** Back, which comes in with the first swipe, and the question that leads on. Both follow the finger. */
@Composable
internal fun StoryButtons(pages: List<StoryPage>, at: Int, position: () -> Float, onBack: () -> Unit, onNext: () -> Unit, modifier: Modifier = Modifier) {
    val hasBack by remember(position) { derivedStateOf { position() > 0.01f } }
    Row(modifier.fillMaxWidth().padding(horizontal = TodayStorySize.side).padding(top = ThesisSpace.m, bottom = TodayStorySize.barToPage)) {
        if (hasBack) {
            Box(
                Modifier.layout { measurable, constraints ->
                    val back = measurable.measure(constraints)
                    val part = position().coerceIn(0f, 1f)
                    layout(((back.width + ThesisSpace.s.roundToPx()) * part).roundToInt(), back.height) {
                        back.placeWithLayer(0, 0) { alpha = part * part }
                    }
                },
            ) { StoryBack(onBack) }
        }
        StoryNext(pages, at, position, onNext, Modifier.weight(1f))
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
private fun StoryNext(pages: List<StoryPage>, at: Int, position: () -> Float, onNext: () -> Unit, modifier: Modifier) {
    StoryButtonBox(onNext, modifier) {
        pages.forEachIndexed { i, page ->
            Text(
                questionFor(pages.getOrNull(i + 1)),
                Modifier
                    .graphicsLayer { alpha = (1f - 2.4f * abs(i - position())).coerceIn(0f, 1f) }
                    .then(if (i == at) Modifier else Modifier.clearAndSetSemantics { }),
                style = TodayStoryType.button,
                color = lookOf(page).top,
                textAlign = TextAlign.Center,
            )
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
            .thesisPress(source, scale = true, shape = ThesisShape.pill)
            .clip(ThesisShape.pill)
            .background(TodayStoryColors.ink)
            .clickable(source, indication = null, role = Role.Button, onClick = onClick)
            .heightIn(min = TodayStorySize.button)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        contentAlignment = Alignment.Center,
    ) { content() }
}
