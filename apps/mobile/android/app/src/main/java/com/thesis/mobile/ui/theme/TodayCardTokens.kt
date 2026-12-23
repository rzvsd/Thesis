package com.thesis.mobile.ui.theme

import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/** The two tones of a company card, from its top left to its bottom right. [TodayFill.ink] reads on both. */
@Immutable
data class CardTones(val light: Color, val deep: Color)

/** Measures, colours, type and timing of the company cards on Today: share certificates in a folder. */
object TodayCardTokens {
    // ---- Colours
    /** In the order of a list; a card's `hue` picks one. */
    val tones: List<CardTones> = listOf(
        CardTones(Color(0xFF96422A), Color(0xFF4E1D12)),
        CardTones(Color(0xFF28609B), Color(0xFF102B4C)),
        CardTones(Color(0xFF17786B), Color(0xFF07372F)),
        CardTones(Color(0xFF754180), Color(0xFF321939)),
        CardTones(Color(0xFF80591B), Color(0xFF3B280A)),
        CardTones(Color(0xFF52692F), Color(0xFF232F12)),
    )
    fun tonesOf(hue: Int): CardTones = tones[hue.mod(tones.size)]
    val ink: Color = Color(0xFFFFFDF8)
    /** Small print. */
    val inkSoft: Color = ink.copy(alpha = 0.9f)
    val rule: Color = ink.copy(alpha = 0.72f)
    val frame: Color = ink.copy(alpha = 0.2f)
    val divider: Color = ink.copy(alpha = 0.3f)
    /** The fill of an answer that is not picked. */
    val unpicked: Color = ink.copy(alpha = 0f)
    /** The answer you gave: a light tint, a firmer line and a tick. */
    val picked: Color = ink.copy(alpha = 0.14f)
    val pickedLine: Dp = 2.dp
    val tick: Dp = 18.dp
    val outline: Color = ink.copy(alpha = 0.63f)
    val barBefore: Color = ink.copy(alpha = 0.5f)
    /** The light that catches the upper edge of the paper. */
    val edge: Color = ink.copy(alpha = 0.3f)
    val press: Color = ink.copy(alpha = 0.08f)
    /** A card's shadow on the one above it. */
    val shadowDark: Color = Color(0xFF000000).copy(alpha = 0.34f)
    val shadowLight: Color = Color(0xFF1A2128).copy(alpha = 0.2f)
    /** The tones reach their deep end here, along the diagonal. */
    const val TONE_END = 0.7f
    const val TONE_ANGLE = 65f

    // ---- The gold bead and what it leaves behind
    val beadLight: Color = Color(0xFFFFF6DF)
    val bead: Color = Color(0xFFE6BF76)
    val beadDeep: Color = Color(0xFF8D6426)
    val beadHalo: List<Color> = listOf(bead.copy(alpha = 0.6f), bead.copy(alpha = 0.2f), Color.Transparent)
    val hot: Color = Color(0xFFFFE2A8)
    val beadRadius: Dp = 7.dp
    val beadGlow: Dp = 24.dp
    val hotGlow: Dp = 20.dp

    // ---- Card
    val corner: Dp = 24.dp
    val shape: RoundedCornerShape = RoundedCornerShape(corner)
    val frameInset: Dp = 7.dp
    val frameCorner: Dp = 17.dp
    val side: Dp = 22.dp
    /** How far a card runs on under the next one. More than a corner and a [fanStep], so no gap can ever show. */
    val under: Dp = 54.dp
    /** The last card ends in its own frame. */
    val lastFoot: Dp = 12.dp
    val edgeLight: Dp = 28.dp
    val shadowBlurDark: Dp = 24.dp
    val shadowUpDark: Dp = 10.dp
    val shadowBlurLight: Dp = 16.dp
    val shadowUpLight: Dp = 4.dp

    // ---- Header
    val headMin: Dp = 104.dp
    /** Without a line there is less to show. */
    val headMinPlain: Dp = 92.dp
    val headTop: Dp = 17.dp
    val headFoot: Dp = 12.dp
    /** Name to line, on a card that waits and on one that is filled in. */
    val nameGap: Dp = 12.dp
    val nameGapFilled: Dp = 6.dp
    val ruleGap: Dp = 8.dp
    val ruleMin: Dp = 40.dp
    /** The rule under a large number. */
    val ruleFilled: Dp = 170.dp
    val ruleWidth: Dp = 1.25.dp
    /** An empty rule lies on the foot of its words; a number stands this far above its own. */
    val ruleDropFilled: Dp = 9.dp
    /** Between the words and the number under them. */
    val numberGap: Dp = 2.dp
    val ruleRow: Dp = 24.dp
    val underGap: Dp = 6.dp

    // ---- Seal
    val seal: Dp = 196.dp
    /** Its centre: from the top, and from the right edge. Closer to the edge on a narrow card. */
    val sealY: Dp = 54.dp
    val sealX: Dp = 66.dp
    val sealXNarrow: Dp = 60.dp
    val narrowCard: Dp = 376.dp
    /** Words beside the seal end this far from its centre. */
    val sealClear: Dp = 96.dp
    /** Large letters need a little more air than that. */
    val nameClear: Dp = 4.dp
    val countGap: Dp = 9.dp
    val countSide: Dp = 12.dp
    /** One stroke of the seal; crossings come out brighter. */
    const val SEAL_STROKE = 0.7f
    /** Outside the band of light, and behind words that need the room (large text). */
    const val SEAL_REST = 0.5f
    const val SEAL_BEHIND = 0.42f
    /** While a seal is cut anew, the old one shows through this much; it has stepped back after this share of the time. */
    const val SEAL_GHOST = 0.3f
    const val SEAL_GHOST_AT = 0.14f
    /** The band of light: its angle (from the horizontal), half its width as a share of the seal, a card's step in it. */
    const val LIGHT_ANGLE = 25f
    const val LIGHT_HALF = 0.21f
    const val LIGHT_STEP = 0.09f
    const val LIGHT_FROM = -0.1f
    const val LIGHT_TRAVEL = 0.95f
    /** Where the light rests when nothing moves it. */
    const val LIGHT_REST = 0.8f
    /** What is left of a seal's lines where the light shines [lit] (0 to 1): a mask, so its colour does not matter. */
    fun lightMask(lit: Float): Color = Color.Black.copy(alpha = SEAL_REST + (1f - SEAL_REST) * lit)

    // ---- Opened
    val bodyTop: Dp = 8.dp
    val bodyFoot: Dp = 26.dp
    val leadMin: Dp = 46.dp
    /** How far the seal reaches into the opened part of a card, and how much room it takes there. */
    val leadBesideSeal: Dp = 40.dp
    val barHeight: Dp = 20.dp
    val barGap: Dp = 7.dp
    val barMin: Dp = 72.dp
    val barColumnGap: Dp = 12.dp
    val barEnd: Dp = 5.dp
    val sectionGap: Dp = 18.dp
    val pairMin: Dp = 50.dp
    /** Kept free around an opened card when the page brings it into view. */
    val reveal: Dp = 16.dp
    const val REVEAL_MAX = 0.82f

    // ---- Type
    private val serifMedium = ThesisType.kpiValue
    /** A name takes the first size it fits in. */
    val names: List<TextStyle> = listOf(27f, 23.5f, 20f, 17f).map {
        ThesisType.title.copy(fontSize = it.sp, lineHeight = (it * 1.06f).sp, letterSpacing = (-0.012).em)
    }
    val numbers: List<TextStyle> = listOf(37f, 32f, 28f, 24f, 20f).map {
        serifMedium.copy(fontSize = it.sp, lineHeight = (it * 1.05f).sp, letterSpacing = (-0.02).em)
    }
    val count: TextStyle = serifMedium.copy(fontSize = 31.sp, lineHeight = 31.sp)
    val countWord: TextStyle = serifMedium.copy(fontSize = 25.sp, lineHeight = 25.sp)
    val countLongWord: TextStyle = serifMedium.copy(fontSize = 21.sp, lineHeight = 21.sp)
    val line: TextStyle = ThesisType.bodySmall.copy(lineHeight = 17.5.sp)
    val lead: TextStyle = ThesisType.subhead.copy(fontSize = 19.sp, lineHeight = 24.sp)
    val question: TextStyle = ThesisType.headline.copy(fontSize = 20.5.sp, lineHeight = 25.sp)
    val note: TextStyle = ThesisType.heroLine.copy(lineHeight = 27.sp)
    val small: TextStyle = ThesisType.bodySmall
    val key: TextStyle = ThesisType.bodySmall.copy(fontSize = 13.sp, lineHeight = 18.5.sp)
    /** Height of capitals and figures, as a share of the type size: for centring by eye, not by line box. */
    const val SERIF_CAP = 0.66f
    const val SANS_CAP = 0.71f

    // ---- Motion (the springs are ThesisMotion.handOpen and spatialSlow)
    /** Openness runs from 0 to 1 over hundreds of pixels: at rest only when it is this close. */
    const val OPEN_REST = 0.0005f
    /** The words come in after the paper has made some room for them. */
    const val WORDS_FROM = 0.18f
    const val WORDS_OVER = 0.55f
    val SealDraw: AnimationSpec<Float> = tween(900, easing = LinearEasing)
    /** One clock for both bars: each waits, then grows. */
    private const val BAR_GROW = 620f
    private const val BAR_WAIT = 120f
    private const val BAR_STEP = 90f
    private const val BARS = BAR_WAIT + BAR_STEP + BAR_GROW
    val BarsGrow: AnimationSpec<Float> = tween(BARS.toInt(), easing = LinearEasing)
    /** How far bar [i] has grown when their clock stands at [time] (0 to 1). */
    fun barAt(i: Int, time: Float): Float = EaseOut.transform(((time * BARS - BAR_WAIT - i * BAR_STEP) / BAR_GROW).coerceIn(0f, 1f))
    val fanStep: Dp = 26.dp
    private const val FAN_DELAY = 35L
    /** The cards slide into place one after the other. */
    suspend fun fanWait(place: Int) = delay(place * FAN_DELAY)
    /** The stack fans in when its top is this far into the window. */
    const val FAN_AT = 0.9f
    const val BEAD_IN_MS = 180
    const val ENGRAVE_MS = 820
    val BeadIn: AnimationSpec<Float> = tween(BEAD_IN_MS)
    val Engrave: AnimationSpec<Float> = tween(ENGRAVE_MS, easing = LinearEasing)
    /** How long a card waits for a bead that the page promised, before it starts by itself. */
    const val BEAD_WAIT_MS = 2_000L
    /** Between these shares of the window's height a rule is well in sight. */
    const val SIGHT_FROM = 0.1f
    const val SIGHT_TO = 0.8f
    /** A cubic ease out, as in the approved prototype. */
    val EaseOut: Easing = CubicBezierEasing(0.215f, 0.61f, 0.355f, 1f)
}
