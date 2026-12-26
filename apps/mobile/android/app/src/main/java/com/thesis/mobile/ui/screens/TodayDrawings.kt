package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.CacheDrawScope
import androidx.compose.ui.draw.DrawResult
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import com.thesis.mobile.ui.theme.TodayStoryColors
import com.thesis.mobile.ui.theme.TodayStoryType
import com.thesis.mobile.ui.today.StoryArt
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * The story's engravings: fine pale lines on a deep colour, as on a share certificate. Each is drawn from a number
 * between 0 (nothing yet) and 1 (finished) that is read while drawing, so a drawing in motion never recomposes. They
 * are laid out in units of one dp at the size of the approved picture, and scale with the room they get. The two
 * drawings with words in them (the orbit, the columns and the bars) are in TodayStoryCharts.kt.
 */

/** The part of its canvas that a drawing has for itself; the page's layout sets it. */
@Stable
internal class ArtRoom {
    var rect by mutableStateOf(Rect.Zero)
}

/** Draws [art] in [room]; [drawn] is how far it is, 0 to 1. The layer must be offscreen: some drawings erase in it. */
@Composable
internal fun Modifier.storyArt(art: StoryArt, room: ArtRoom, drawn: () -> Float): Modifier {
    val measurer = rememberTextMeasurer()
    val words = rememberArtWords()
    return drawWithCache {
        val r = room.rect
        if (r.width <= 0f || r.height <= 0f) return@drawWithCache onDrawBehind { }
        when (art) {
            StoryArt.Sea -> sea(r, drawn)
            is StoryArt.Seal -> seal(art, r, drawn)
            is StoryArt.Numeral -> numeral(art.text, measurer, r, drawn)
            is StoryArt.Orbit -> orbit(art.bodies, measurer, words, r, drawn)
            is StoryArt.Week -> week(art.columns, measurer, words, r, drawn)
            is StoryArt.Bars -> bars(art.bars, measurer, words, r, drawn)
            is StoryArt.Done -> done(r, art.isWhole, drawn)
        }
    }
}

internal fun artEase(t: Float): Float = 1f - (1f - t.coerceIn(0f, 1f)).pow(3)
internal fun artPart(t: Float): Float = t.coerceIn(0f, 1f)
internal fun artMix(a: Float, b: Float, t: Float): Float = a + (b - a) * t

private val Line get() = TodayStoryColors.line

// ---- The sea

private const val SEA_HIGH = 530f
private const val SUN = 62f
private const val WAVES = 17
/** How wide the strokes of light are, line after line, so they do not make a neat triangle. */
private val Glints = floatArrayOf(1f, 0.55f, 0.85f, 0.4f, 1.1f, 0.6f)

private fun CacheDrawScope.sea(r: Rect, drawn: () -> Float): DrawResult {
    val u = min(density, r.height / SEA_HIGH)
    val horizon = r.top + r.height * 0.56f
    val sunX = r.left + r.width * 0.62f
    val sun = SUN * u
    val path = Path()
    val sails = boat(u)
    val hatch = List(((2 * sun) / (5f * u)).toInt() + 1) { -sun + it * 5f * u }
    // Light lies on the water under the sun, so the lines are brightest there.
    val light = Brush.horizontalGradient(0f to TodayStoryColors.lineFar, 0.62f to Line, 1f to TodayStoryColors.lineFar)
    val waves = List(WAVES) { Stroke((0.9f + it * 0.05f) * u, cap = StrokeCap.Round) }
    val glints = List(WAVES) { Stroke((1.4f + it * 0.08f) * u) }
    val rim = Stroke(2f * u)
    return onDrawBehind {
        val t = drawn()
        val e = artEase(t)
        val sunY = artMix(horizon + 60f * u, horizon - 74f * u, e)
        clipRect(bottom = horizon) {
            hatch.forEach { y ->
                val half = sqrt((sun * sun - y * y).coerceAtLeast(0f))
                drawLine(Line, Offset(sunX - half, sunY + y), Offset(sunX + half, sunY + y), 1.1f * u, alpha = 0.9f)
            }
            drawCircle(Line, sun, Offset(sunX, sunY), alpha = 0.9f, style = rim)
        }
        for (l in 0 until WAVES) {
            val alpha = 0.75f * (1f - l / 19f) * artPart(t * 3f - l * 0.08f)
            if (alpha <= 0f) continue
            val y = horizon + (l * l * 0.62f + l * 3.4f) * u
            path.rewind()
            var x = 0f
            while (x <= size.width + 6f * u) {
                val s = sin(x / u * 0.035f / (1f + l * 0.07f) + l * 1.7f + t * 2.4f) * (1.2f + l * 0.42f) * u
                if (x == 0f) path.moveTo(x, y + s) else path.lineTo(x, y + s)
                x += 6f * u
            }
            drawPath(path, light, alpha, waves[l])
            // The sun's path on the water: short bright strokes, wider and further apart towards you.
            val glint = (12f + l * 3.6f) * u * Glints[l % Glints.size] * artPart(e * 1.6f - 0.6f)
            if (glint > 0f) clipRect(sunX - glint, right = sunX + glint) { drawPath(path, Line, 1f - l / 20f, glints[l]) }
        }
        val rest = 1f - t
        withTransform({
            translate(artMix(r.left - 60f * u, r.left + r.width * 0.3f, e), horizon + (22f + sin(t * 7f) * 2f * rest) * u)
            rotate(Math.toDegrees(sin(t * 6f) * 0.04 * rest).toFloat(), Offset.Zero)
        }) {
            drawPath(sails.hull, Line)
            drawPath(sails.main, Line)
            // The small sail lies in the shade; no wave shows through it.
            drawPath(sails.fore, Line, blendMode = BlendMode.DstOut)
            drawPath(sails.fore, Line, alpha = 0.7f)
        }
    }
}

private class Boat(val hull: Path, val main: Path, val fore: Path)

/** A small boat under sail; the origin is on the water line, under its mast. */
private fun boat(u: Float) = Boat(
    hull = Path().apply { moveTo(-44f * u, -2f * u); lineTo(38f * u, -2f * u); lineTo(24f * u, 14f * u); lineTo(-32f * u, 14f * u); close() },
    main = Path().apply { moveTo(0f, -78f * u); quadraticTo(-34f * u, -36f * u, -38f * u, -8f * u); lineTo(0f, -8f * u); close() },
    fore = Path().apply { moveTo(5f * u, -64f * u); quadraticTo(26f * u, -32f * u, 28f * u, -8f * u); lineTo(5f * u, -8f * u); close() },
)

// ---- A company's seal

private const val SEAL = 340f

private fun CacheDrawScope.seal(art: StoryArt.Seal, r: Rect, drawn: () -> Float): DrawResult {
    val across = min(SEAL * density, min(r.width - 2 * 24f * density, r.height))
    return onDrawBehind {
        val t = drawn()
        val edge = if (art.isNew) SealEdge.New(artEase(t * 1.6f - 0.6f)) else SealEdge.None
        drawSeal(art.seal, r.center, across, Line, alpha = 0.9f, turn = t, edge = edge)
    }
}

// ---- A number or a letter

private const val NUMERAL = 250f

private fun CacheDrawScope.numeral(text: String, measurer: TextMeasurer, r: Rect, drawn: () -> Float): DrawResult {
    val full = min(NUMERAL * density, r.height * 1.15f)
    val wide = measurer.measure(text, TodayStoryType.numeral(full, this)).size.width
    // A longer figure ("$478.8B") is as large as the width allows.
    val em = full * min(1f, (r.width - 2 * 24f * density) / wide)
    val glyphs = measurer.measure(text, TodayStoryType.numeral(em, this))
    val base = r.center.y + em * 0.33f
    val at = Offset(r.center.x - glyphs.size.width / 2f, base - glyphs.firstBaseline)
    val box = Rect(at.x - em * 0.1f, base - em * 0.8f, at.x + glyphs.size.width + em * 0.1f, base + em * 0.15f)
    val lines = hatch(box, em / NUMERAL)
    val rim = Stroke(em * 0.0056f, join = StrokeJoin.Round)
    val mask = Paint().apply { blendMode = BlendMode.DstIn }
    return onDrawBehind {
        val t = drawn()
        clipRect(right = box.left + box.width * artEase(t)) { drawPath(lines, Line) }
        // Only what lies inside the figure stays.
        drawIntoCanvas { canvas ->
            canvas.saveLayer(Rect(Offset.Zero, size), mask)
            // Said on purpose: on Android a measured text keeps the style it was last drawn with, which is the rim's.
            drawText(glyphs, Line, at, drawStyle = Fill)
            canvas.restore()
        }
        drawText(glyphs, Line, at, alpha = artPart(t * 2f), drawStyle = rim)
    }
}

/** Waving lines that swell and thin out as a graver's do: heavier to the lower right, as if light came from the left. */
private fun hatch(box: Rect, u: Float) = Path().apply {
    val step = 6f * u
    val points = (box.width / step).toInt() + 2
    var y = box.top - 6f * u
    while (y < box.bottom + 6f * u) {
        fun mid(i: Int): Float { val x = i * step; return y + sin(x / u * 0.03f + y / u * 0.02f) * 5f * u }
        fun half(i: Int): Float {
            val shade = (i * step / box.width + (y - box.top) / box.height) / 2f
            return (0.6f + 0.7f * artPart(shade)) * u
        }
        moveTo(box.left, mid(0) - half(0))
        for (i in 1 until points) lineTo(box.left + i * step, mid(i) - half(i))
        for (i in points - 1 downTo 0) lineTo(box.left + i * step, mid(i) + half(i))
        close()
        y += 5f * u
    }
}

// ---- The end

private const val DONE = 280f

private fun CacheDrawScope.done(r: Rect, isWhole: Boolean, drawn: () -> Float): DrawResult {
    val across = min(DONE * density, min(r.width, r.height))
    val u = across / DONE
    val tick = Stroke(7f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val path = Path()
    val gold = TodayStoryColors.gold
    return onDrawBehind {
        val t = drawn()
        val c = r.center
        rotate(Math.toDegrees((1f - artEase(t)) * -0.9).toFloat(), c) {
            drawSeal(PageSeal, c, across, gold, alpha = 0.85f, turn = t, edge = SealEdge.New(artEase(t)))
        }
        if (!isWhole) return@onDrawBehind
        drawCircle(TodayStoryColors.hub, 44f * u * artEase(t * 3f - 1.2f), c)
        val e = artPart(t * 2.4f - 1.3f) * 2.6f
        if (e > 0f) {
            val down = artPart(e)
            val up = artPart((e - 1f) / 1.6f)
            path.rewind()
            path.moveTo(c.x - 19f * u, c.y + u)
            path.lineTo(c.x + artMix(-19f, -5f, down) * u, c.y + artMix(1f, 15f, down) * u)
            if (up > 0f) path.lineTo(c.x + artMix(-5f, 21f, up) * u, c.y + artMix(15f, -15f, up) * u)
            drawPath(path, gold, style = tick)
        }
    }
}
