package com.thesis.mobile.ui.screens

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.LinearGradientShader
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.PaintingStyle
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.VertexMode
import androidx.compose.ui.graphics.Vertices
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.unit.Density
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.today.LandScene
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

/**
 * One engraved range, built once and then only moved. Its lines are thin ribbons of triangles instead of paths: some
 * forty long curved lines are slow to redraw as paths on a phone, while a mesh goes to the graphics chip as it is. A
 * ribbon has soft edges of half a pixel, and swells on the side of a hill that lies in the shadow, as a cut by hand does.
 *
 * Everything is measured from the range's horizon at today: right is later, up is higher. [days] is what can come into view.
 */
internal class LandRelief(
    private val scene: LandScene,
    private val lane: Int,
    private val amp: Float,
    /** Below this (from the horizon) nothing is seen any more. */
    private val floorAt: Float,
    private val look: LandLook,
    private val days: ClosedFloatingPointRange<Float>,
    density: Density,
) {
    private val step = with(density) { LandSize.step.toPx() }
    private val gap = with(density) { LandSize.lineGap.toPx() }
    private val outline = with(density) { LandSize.outline.toPx() }
    private val line = with(density) { LandSize.line.toPx() }
    private val swell = with(density) { LandSize.swell.toPx() }
    private val foot = with(density) { LandSize.foot.toPx() }
    private val ink = look.lanes[lane]

    private val body = Path().apply {
        val from = floor(days.start).toInt() * POINTS
        val to = ceil(days.endInclusive).toInt() * POINTS
        // Far below the picture, so that a range that is still rising already hides what is behind its foot.
        val deep = floorAt * DEEP
        moveTo(xAt(from), deep)
        for (i in bends(from, to)) lineTo(xAt(i), -heightAt(i) * amp)
        lineTo(xAt(to), deep)
        close()
    }
    // The outline lies on this edge, so it needs no soft one of its own; the phone then keeps the shape between frames.
    private val fill = Paint().apply {
        isAntiAlias = false
        shader = LinearGradientShader(
            Offset(0f, -amp), Offset(0f, foot),
            listOf(ink.copy(alpha = look.tint).compositeOver(look.crest), look.ground),
        )
    }
    // Android 8 cannot draw meshes: there a hair line keeps the hills' outline. Everywhere else the outline covers it.
    private val hair = Paint().apply {
        color = ink
        style = PaintingStyle.Stroke
        strokeWidth = 0f
    }
    // White, because a mesh multiplies its own colours with the paint's.
    private val plain = Paint().apply { color = Color.White }
    private val pieces = HashMap<Int, Vertices>()

    private fun xAt(point: Int): Float = point * step / POINTS

    private fun heightAt(point: Int): Float = scene.height(lane, point / POINTS.toFloat())

    /** The points from [from] to [to] that the ground needs to look round: many on a summit, few on the plain. */
    private fun bends(from: Int, to: Int): List<Int> = buildList {
        add(from)
        var last = from
        for (i in from + 1 until to) {
            // How far the middle would lie off the ground if the line went straight on to the next point.
            val middle = (last + i + 1) / 2f / POINTS
            val off = scene.height(lane, middle) - (heightAt(last) + heightAt(i + 1)) / 2f
            if (abs(off) * amp > ROUND || i - last >= POINTS) {
                add(i)
                last = i
            }
        }
        add(to)
    }

    /** Draws what lies between the days [from] and [to]. The canvas already stands on the horizon at today. */
    fun draw(canvas: Canvas, from: Float, to: Float) {
        canvas.drawPath(body, fill)
        canvas.drawPath(body, hair)
        for (piece in floor(from / PIECE).toInt()..floor(to / PIECE).toInt()) {
            canvas.drawVertices(pieces.getOrPut(piece) { engrave(piece * PIECE) }, BlendMode.Modulate, plain)
        }
    }

    /** The lines of [PIECE] days from [day] on. */
    private fun engrave(day: Int): Vertices {
        val at = bends(day * POINTS, (day + PIECE) * POINTS)
        val heights = FloatArray(at.size) { heightAt(at[it]) }
        // How much the ground falls in one day.
        val falls = FloatArray(at.size) { (heightAt(at[it] - 1) - heightAt(at[it] + 1)) * POINTS / 2f }
        val ribbons = Ribbons()
        for (l in LandSize.LINES - 1 downTo 0) {
            val flat = 1f - l / LandSize.LINES.toFloat()
            val bend = amp * flat.pow(1.5f)
            if (l * gap - heights.max() * bend > floorAt) continue
            ribbons.start(ink.copy(alpha = (if (l == 0) OUTLINE_ALPHA else look.cut) * flat.pow(0.8f)), if (l == 0) outline else line)
            for (i in at.indices) {
                ribbons.point(
                    x = xAt(at[i]),
                    y = l * gap - heights[i] * bend,
                    slope = falls[i] * bend / step,
                    swell = swell * (falls[i] * SHADE - SHADE_FROM).coerceIn(0f, 1f),
                )
            }
        }
        return ribbons.build()
    }

    companion object {
        /** The finest points of a line in one day, and how far (in px) a line may cut a corner to need fewer. */
        private const val POINTS = 16
        private const val ROUND = 0.3f
        /** The lines are cut into pieces of this many days, and only the pieces in view are drawn. */
        private const val PIECE = 6
        private const val DEEP = 40f
        private const val OUTLINE_ALPHA = 0.95f
        /** From how steep a fall on (in heights a day) a cut swells, and how fast. */
        private const val SHADE = 3.9f
        private const val SHADE_FROM = 0.15f
    }
}

/** Collects lines as ribbons with soft edges. */
private class Ribbons {
    private val points = ArrayList<Offset>()
    private val colors = ArrayList<Color>()
    private val corners = ArrayList<Int>()
    private var color = Color.Unspecified
    private var clear = Color.Unspecified
    private var core = 0f
    private var edge = 0f
    private var count = 0

    fun start(color: Color, width: Float) {
        // A line thinner than a pixel stays one pixel wide and gets paler instead.
        this.color = color.copy(alpha = color.alpha * min(1f, width))
        clear = color.copy(alpha = 0f)
        core = max(0f, width / 2f - 0.5f)
        edge = core + 1f
        count = 0
    }

    /** [slope] is how much the line falls for each step to the right; [swell] is added on its lower side. */
    fun point(x: Float, y: Float, slope: Float, swell: Float) {
        val len = sqrt(1f + slope * slope)
        val nx = -slope / len
        val ny = 1f / len
        val at = points.size
        points += Offset(x - nx * edge, y - ny * edge)
        points += Offset(x - nx * core, y - ny * core)
        points += Offset(x + nx * core, y + ny * core + swell)
        points += Offset(x + nx * edge, y + ny * edge + swell)
        colors += clear
        colors += color
        colors += color
        colors += clear
        if (count++ > 0) for (k in 0 until 3) {
            val a = at + k
            corners += a - 4
            corners += a - 3
            corners += a
            corners += a
            corners += a - 3
            corners += a + 1
        }
    }

    fun build(): Vertices = Vertices(VertexMode.Triangles, points, points, colors, corners)
}
