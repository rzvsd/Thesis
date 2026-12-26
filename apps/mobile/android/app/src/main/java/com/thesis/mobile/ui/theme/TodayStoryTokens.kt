package com.thesis.mobile.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Immutable
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/*
 * The colours, measures, type and times of "Today in one minute". It looks the same in both themes: each page has its
 * own deep colour with pale engraving on it (TodayColorsTest checks that its text reads on both ends of the colour).
 */

/** The colour of a page, from its top to just past its foot. */
@Immutable
data class StoryLook(val top: Color, val foot: Color) {
    fun brush(size: Size): Brush {
        // Ten degrees off the vertical, as light falls on a sheet that is held; the last part lies below the foot.
        val x = sin(TILT)
        val y = cos(TILT)
        val length = abs(size.width * x) + abs(size.height * y)
        val start = Offset(size.width / 2 - x * length / 2, size.height / 2 - y * length / 2)
        return Brush.linearGradient(listOf(top, foot), start, start + Offset(x * length * REACH, y * length * REACH))
    }

    private companion object {
        const val TILT = 0.1745f
        const val REACH = 1.3f
    }
}

object TodayStoryColors {
    /** Text, and the filled button; on the button the text has the page's own dark. */
    val ink = Color(0xFFFFFDF8)
    /** The engraving. */
    val line = Color(0xFFFFF3DC)
    /** The same, away from the light on the water. */
    val lineFar = Color(0x80FFF3DC)
    /** The seal and the tick of the last page, and the disc the tick stands on. */
    val gold = Color(0xFFF0CF8F)
    val hub = Color(0xFF0F3D33)
    /** Behind the pages, and what they dim into. */
    val frame = Color(0xFF0A0A0A)

    val calm = StoryLook(Color(0xFF14202E), Color(0xFF3B5674))
    val companies = StoryLook(Color(0xFF2A1C10), Color(0xFF7A5426))
    val date = StoryLook(Color(0xFF0E2033), Color(0xFF28609B))
    val ahead = StoryLook(Color(0xFF241129), Color(0xFF754180))
    val done = StoryLook(Color(0xFF0B2A22), Color(0xFF17786B))

    /** A company's page, in the order of [TodayCardTokens.tones]. Its foot is also the colour of its disc. */
    private val cards = listOf(
        StoryLook(Color(0xFF4E1D12), Color(0xFF96422A)),
        StoryLook(Color(0xFF102B4C), Color(0xFF28609B)),
        StoryLook(Color(0xFF07372F), Color(0xFF17786B)),
        StoryLook(Color(0xFF321939), Color(0xFF754180)),
        StoryLook(Color(0xFF38260A), Color(0xFF7D5A1C)),
        StoryLook(Color(0xFF1F2C10), Color(0xFF536A2E)),
    )

    fun card(hue: Int): StoryLook = cards[hue.mod(cards.size)]

    val all: List<StoryLook> get() = listOf(calm, companies, date, ahead, done) + cards
}

object TodayStorySize {
    val side: Dp = 28.dp
    val barTop: Dp = 4.dp
    val barToPage: Dp = 14.dp
    val dash: Dp = 4.dp
    val dashGap: Dp = 5.dp
    /** With more pages than this the dashes would be dots: the place is said in words, with one line that fills. */
    const val MOST_DASHES = 8
    val pageToButtons: Dp = 28.dp
    val button: Dp = 56.dp
    /** Round ends as long as its words fit on one line; more lines make it a rounded box, not a balloon. */
    val buttonShape: RoundedCornerShape = RoundedCornerShape(28.dp)
    /**
     * In a window lower than this at normal text (a phone on its side, a small phone, large words) the headline and the
     * room between things are smaller, so that the drawing stays in sight.
     */
    val low: Dp = 640.dp
    /** Where a page that scrolls inside itself goes on, its words fade over this. */
    val fade: Dp = 28.dp
    /** The room a drawing keeps to the words above and below it. */
    val artGap: Dp = 20.dp
    /** Below this a drawing that only decorates gives way to the words. */
    val artMin: Dp = 150.dp
    /** A drawing that says something never gets less than this; the page scrolls instead. */
    val artSays: Dp = 220.dp
    /** From this width on, a page that is wider than high puts its drawing beside the words. */
    val wide: Dp = 560.dp
    /** How much further a drawing travels than its page. */
    val depth: Dp = 24.dp
    /** Pulled down further than this, the story closes; or thrown faster than [closeSpeed] a second. */
    val closeAt: Dp = 110.dp
    val closeSpeed: Dp = 1100.dp

    private val corner: Dp = 36.dp

    /** The corners of a page that is [away] from its place, 0 to 1: square at rest, round as soon as it moves. */
    fun page(away: Float): RoundedCornerShape = RoundedCornerShape(corner * (away * 8f).coerceIn(0f, 1f))
}

object TodayStoryMotion {
    /** A drawing draws itself once, after a breath. */
    const val DrawMs = 1300
    const val DrawDelayMs = 140
    /** More than this of a page in view starts its drawing. */
    const val StartsAt = 0.4f
    /** A page that is a whole page away: its size, and how dark it is. */
    const val AwayScale = 0.94f
    const val AwayDim = 0.5f
    /** Pulled down, the story follows a little slower than the finger and shrinks a little. */
    const val PullFollow = 0.7f
    const val PullShrink = 0.00033f
}

object TodayStoryType {
    val headline = ThesisType.display.copy(fontSize = 44.sp, lineHeight = 46.sp)
    val headlineLow = ThesisType.title
    /** A company's story says a whole sentence, up to 90 letters. */
    val headlineSentence = ThesisType.display.copy(fontSize = 34.sp, lineHeight = 38.sp)
    val text = ThesisType.subhead.copy(lineHeight = 28.sp, lineBreak = LineBreak.Paragraph)

    val button = ThesisType.rowTitle.copy(fontSize = 16.sp, lineHeight = 21.sp)

    /** Words inside a drawing: a disc's number, a name, and a day of the week with its number. */
    val mark = ThesisType.rowTitle.copy(fontSize = 14.5.sp)
    val name = ThesisType.button.copy(lineHeight = 17.sp)
    val weekday = ThesisType.bodySmall
    val day = ThesisType.kpiValue.copy(fontSize = 22.sp, lineHeight = 26.sp)

    /** [style] at [by] times its size, for words that have to fit a narrow place. */
    fun scaled(style: TextStyle, by: Float): TextStyle =
        if (by == 1f) style else style.copy(fontSize = style.fontSize * by, lineHeight = if (style.lineHeight.isSp) style.lineHeight * by else style.lineHeight)

    /** The engraved numeral, [px] high; it belongs to the drawing, so it does not follow the user's font size. */
    fun numeral(px: Float, density: Density): TextStyle =
        with(density) { ThesisType.display.copy(fontSize = px.toSp(), lineHeight = px.toSp()) }
}
