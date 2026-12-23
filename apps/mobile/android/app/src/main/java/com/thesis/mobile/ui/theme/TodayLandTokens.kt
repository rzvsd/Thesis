package com.thesis.mobile.ui.theme

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thesis.mobile.ui.today.LandScene
import com.thesis.mobile.ui.today.LandSky
import kotlin.math.min

/** The sky at one time of day: from nothing at the top ([clear]) through [high] to [low] at the horizon. */
@Immutable
data class LandSkyColors(val high: Color, val low: Color) {
    val clear: Color get() = high.share(0f)

    internal companion object {
        fun of(high: Long, low: Long, lowAlpha: Float) = LandSkyColors(Color(high).copy(alpha = 0.85f), Color(low).copy(alpha = lowAlpha))
    }
}

/** The same ink at a [share] of its strength. */
internal fun Color.share(share: Float): Color = copy(alpha = alpha * share)

/** The colours of the landscape of dates in one theme. */
@Immutable
data class LandLook(
    val morning: LandSkyColors,
    val afternoon: LandSkyColors,
    val night: LandSkyColors,
    /** The inks of the three ranges, back to front: world, economy, companies. */
    val lanes: List<Color>,
    /** The hills themselves under their lines: at the top, and at the foot, where they melt into the page. */
    val crest: Color,
    val ground: Color,
    /** How strongly a hill is tinted with its ink at the top. */
    val tint: Float,
    /** How strong the engraved lines are below the outline. */
    val cut: Float,
    /** The sun or the moon, and the light around each. */
    val disc: Color,
    val sunGlow: Color,
    val moonGlow: Color,
    /** The light around the bead. */
    val beadGlow: Color,
) {
    /** The gold of the reader's own companies: also today, the bead's line and the number under it. */
    val gold: Color get() = lanes[LandScene.COMPANIES]

    /** The top of a range's hills: the page with a breath of the range's ink. */
    fun crest(lane: Int): Color = lanes[lane].copy(alpha = tint).compositeOver(crest)

    fun sky(at: LandSky): LandSkyColors = when (at) {
        LandSky.Morning -> morning
        LandSky.Afternoon -> afternoon
        LandSky.Night -> night
    }

    /** The light around the sun or the moon. */
    fun light(at: LandSky): Color = if (at == LandSky.Night) moonGlow else sunGlow

    /**
     * What lies right behind a word on the picture, so that no line runs through it: the sky as it is there, [high] 0 to 1
     * from the page's colour to the full sky, [near] 0 to 1 towards the sun. In front of the sun it keeps some shade, or the
     * word could not be read.
     */
    fun behindWords(at: LandSky, high: Float, near: Float): Color =
        light(at).share(min(near, SHADE)).compositeOver(lerp(ground, sky(at).high.compositeOver(ground), high))

    companion object {
        private const val SHADE = 0.35f
        private val Dark = LandLook(
            morning = LandSkyColors.of(0xFF3A2A1C, 0xFFC98B4E, 0.55f),
            afternoon = LandSkyColors.of(0xFF1C2C40, 0xFF7FA9D6, 0.55f),
            night = LandSkyColors.of(0xFF111827, 0xFF5A6B8C, 0.55f),
            lanes = listOf(Color(0xFFC493CB), Color(0xFF83B1E6), Color(0xFFE0B86C)),
            crest = Color(0xFF14110D),
            ground = Color(0xFF0A0A0A),
            tint = 0.20f,
            cut = 0.62f,
            disc = Color(0xFFE9C98A),
            sunGlow = Color(0xFFE9C98A).copy(alpha = 0.30f),
            moonGlow = Color(0xFFE9C98A).copy(alpha = 0.16f),
            beadGlow = Color(0xFFE0B86C).copy(alpha = 0.55f),
        )
        private val Paper = LandLook(
            morning = LandSkyColors.of(0xFFF3DCC0, 0xFFD98F4A, 0.50f),
            afternoon = LandSkyColors.of(0xFFD5E2EE, 0xFF5D8FC0, 0.50f),
            night = LandSkyColors.of(0xFFCFD3DE, 0xFF59658A, 0.50f),
            lanes = listOf(Color(0xFF7A3F84), Color(0xFF1F5C99), Color(0xFF7A5210)),
            crest = Color(0xFFFBF8F1),
            ground = Color(0xFFF5F1E8),
            tint = 0.20f,
            cut = 0.62f,
            disc = Color(0xFFA8742A),
            sunGlow = Color(0xFFE79F45).copy(alpha = 0.34f),
            moonGlow = Color(0xFFE79F45).copy(alpha = 0.24f),
            beadGlow = Color(0xFFDE9A33).copy(alpha = 0.60f),
        )

        fun of(p: ThesisPalette): LandLook = if (p.isLight) Paper else Dark

        /** The bead is the same gold ball in both themes: its light, its body and its shadow side. */
        val beadLight = Color(0xFFFFF6DF)
        val beadBody = Color(0xFFE6BF76)
        val beadShade = Color(0xFF8D6426)

        /** Not colours to look at: a mesh keeps its own inks under [mesh], and an edge is taken away from [solid] to nothing. */
        val mesh = Color.White
        val solid = Color.Black
    }
}

/** The measures of the landscape of dates. */
object LandSize {
    val minHeight: Dp = 230.dp
    val maxHeight: Dp = 292.dp
    /** One day. */
    val step: Dp = 27.dp
    /** Where the bead stands, as a share of the width. */
    const val BEAD = 0.36f

    /** The horizon of each range and the height of its tallest hill, back to front, as shares of the height. */
    val horizon = floatArrayOf(0.60f, 0.72f, 0.845f)
    val rise = floatArrayOf(0.25f, 0.37f, 0.47f)
    /** The lower edge of the sky, behind the first range. */
    const val SKY = 0.86f
    /** While the page scrolls, a range further back moves this much more than the one before it. */
    val parallax: Dp = 8.dp

    // ---- Engraving
    const val LINES = 15
    val lineGap: Dp = 5.2.dp
    val outline: Dp = 1.1.dp
    val line: Dp = 0.85.dp
    /** How much a cut swells on the steepest shadow side. */
    val swell: Dp = 1.5.dp
    /** The foot of a hill, below its horizon, where its tint ends. */
    val foot: Dp = 40.dp

    // ---- Edges
    val fadeTop: Dp = 70.dp
    val fadeLeft: Dp = 34.dp
    val fadeRight: Dp = 46.dp
    /** The ground melts into the page over this share of the height. */
    const val FADE_GROUND = 0.09f

    // ---- Sun, moon, bead
    val sun: Dp = 34.dp
    val moon: Dp = 20.dp
    val sunLine: Dp = 4.2.dp
    val star: Dp = 1.1.dp
    val bead: Dp = 6.6.dp
    /** The middle of the bead stands this much over the ground. */
    val beadLift: Dp = 6.dp
    val beadGlow: Dp = 24.dp
    val meridian: Dp = 1.2.dp

    // ---- Names and ruler
    /** From the top of a hill to the baseline of its name, and from one row of names to the next. */
    val nameGap: Dp = 17.dp
    val nameRow: Dp = 18.dp
    val nameMax: Dp = 168.dp
    val halo: Dp = 5.dp
    val leader: Dp = 1.dp
    val leaderDash: Dp = 2.5.dp
    val edge: Dp = 20.dp
    val rulerFoot: Dp = 7.dp
    val capHeight: Dp = 13.dp
    val todayDot: Dp = 1.7.dp
    val weekendDot: Dp = 1.3.dp

    // ---- Text
    val bell: Dp = 18.dp
    val focus: Dp = 12.dp
}

/** Type on the picture. It grows with the reader's font size up to [ThesisType.MAX_DISPLAY_SCALE]. */
object LandType {
    val name: TextStyle = ThesisType.tape
    val day: TextStyle = ThesisType.bodySmall.tnum()
    val dayBusy: TextStyle = day.copy(fontWeight = FontWeight.SemiBold)
    val dayUnderBead: TextStyle = ThesisType.statValue
    val month: TextStyle = ThesisType.navLabel
}

object LandMotion {
    private const val RISE_MS = 1500
    private const val SWING_MS = 420
    /** A land that moves faster than this many days a second cannot be read along with; below [CALM] it can again. */
    const val FAST = 7f
    const val CALM = 6f
    /** The text while the land flies, and where it comes back from. */
    const val TEXT_DIM = 0.25f
    const val TEXT_FROM = 0.35f
    /** Names slide to their place, this share of the way each second (as a rate of decay). */
    const val NAME_RATE = 10.5f
    /** No throw is faster than this many days a second. */
    const val MAX_THROW = 60f
    /** Further than this many days is a journey, not a step. */
    const val FAR = 9
    /** In days: closer than this to its goal, the land has arrived. */
    const val ARRIVED = 0.004f

    /** The ranges come up when the page is first seen; [done] is how much of that already happened. */
    fun rise(done: Float): FiniteAnimationSpec<Float> = tween(((1f - done) * RISE_MS).toInt(), easing = LinearEasing)

    /** The bell swings once, in degrees, when a reminder is set. */
    val swing: FiniteAnimationSpec<Float> = keyframes {
        durationMillis = SWING_MS
        14f at SWING_MS / 4
        -10f at SWING_MS / 2
        4f at SWING_MS * 3 / 4
        0f at SWING_MS
    }
}

/** The three small signs of the text under the land, drawn with one round pen. */
object LandGlyphs {
    val previous: ImageVector by lazy { glyph("PreviousDate") { moveTo(15f, 5f); lineToRelative(-7f, 7f); lineToRelative(7f, 7f) } }
    val next: ImageVector by lazy { glyph("NextDate") { moveTo(9f, 5f); lineToRelative(7f, 7f); lineToRelative(-7f, 7f) } }
    val bell: ImageVector by lazy { bell(filled = false) }
    val bellSet: ImageVector by lazy { bell(filled = true) }

    private fun bell(filled: Boolean) = glyph(if (filled) "BellSet" else "Bell", filled) {
        moveTo(6f, 17f); verticalLineTo(11f)
        arcToRelative(6f, 6f, 0f, false, true, 12f, 0f)
        verticalLineToRelative(6f); lineToRelative(1.5f, 2f); horizontalLineToRelative(-15f); close()
        moveTo(10f, 21.5f); horizontalLineToRelative(4f)
    }

    private fun glyph(name: String, filled: Boolean = false, draw: PathBuilder.() -> Unit): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).path(
            fill = if (filled) SolidColor(Color.Black) else null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.7f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = draw,
        ).build()
}
