package com.thesis.mobile.ui.screens

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import com.thesis.mobile.ui.today.SealSpec
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * The seal of a company, engraved like the rosette on a share certificate. Its lines are worked out once for each
 * company and only scaled when drawn: no sines and no new paths in a frame.
 */

/** The ring around a seal: none, a dashed one for results still to come, or a new engraved one, [share] of it cut. */
internal sealed interface SealEdge {
    data object None : SealEdge
    data object Waiting : SealEdge
    data class New(val share: Float) : SealEdge
}

/** The page's own seal: under its last line, and at the end of the story. */
internal val PageSeal = SealSpec(listOf(14.0, 22.0, 18.0, 28.0, 24.0, 34.0, 30.0, 42.0), petals = 8)

/**
 * Draws [seal] centred at [center], [diameter] px wide, in [color]. [turn] 0 to 1 cuts its rings one after another.
 * One ring for each quarter: the faster sales grew, the deeper its waves; a quarter without a number has no ring.
 */
internal fun DrawScope.drawSeal(
    seal: SealSpec,
    center: Offset,
    diameter: Float,
    color: Color,
    alpha: Float = 1f,
    turn: Float = 1f,
    edge: SealEdge = SealEdge.None,
) {
    val cut = SealCut.of(seal)
    val hair = hairAt(diameter)
    atSize(center, diameter) {
        cut.rings.forEachIndexed { q, strands ->
            val part = easeOut((turn * 1.7f - q * 0.1f).coerceIn(0f, 1f))
            if (part > 0f) for (strand in strands) drawPath(strand.upTo(part), color, alpha, hair)
        }
    }
    if (edge != SealEdge.None) drawSealEdge(seal, center, diameter, color, alpha, edge)
}

/** Only the ring around [seal]. */
internal fun DrawScope.drawSealEdge(seal: SealSpec, center: Offset, diameter: Float, color: Color, alpha: Float, edge: SealEdge) {
    when (edge) {
        SealEdge.None -> Unit
        SealEdge.Waiting -> atSize(center, diameter) { drawCircle(color, RIM, Offset.Zero, alpha, Dashes) }
        is SealEdge.New -> if (edge.share > 0f) {
            val cut = SealCut.of(seal)
            val hair = hairAt(diameter)
            atSize(center, diameter) { for (strand in cut.edge) drawPath(strand.upTo(edge.share), color, alpha, hair) }
        }
    }
}

private inline fun DrawScope.atSize(center: Offset, diameter: Float, draw: DrawScope.() -> Unit) = withTransform({
    translate(center.x, center.y)
    scale(diameter / WIDTH, diameter / WIDTH, Offset.Zero)
}, draw)

/** A large seal has finer lines, not thicker ones: never more than 1 dp on the screen. */
private fun DrawScope.hairAt(diameter: Float): Stroke =
    if (diameter * HAIR <= density) Hair else Stroke(density / diameter * WIDTH)

/** The width the lines are worked out at. */
private const val WIDTH = 1000f
private const val RIM = WIDTH * 0.468f
private const val HAIR = 0.0041f
private val Hair = Stroke(WIDTH * HAIR)
private val Dashes = Stroke(WIDTH * 0.007f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(WIDTH * 0.015f, WIDTH * 0.026f)))

private const val STEPS_PER_PETAL = 12
private const val STEPS_MIN = 96

/** The lines of one seal: its rings from the inside out, and the one that a new quarter adds around them. */
private class SealCut(seal: SealSpec) {
    val rings: List<List<Strand>> = seal.growth.mapIndexed { q, growth ->
        if (growth == null) return@mapIndexed emptyList()
        val wave = WIDTH * (0.004f + 0.046f * sqrt(growth.coerceIn(0.0, 100.0).toFloat() / 100f))
        strands(seal.petals, 3, WIDTH * (0.2f + q * 0.033f), wave, 0.67f, q * 0.13f)
    }
    val edge: List<Strand> by lazy { strands(seal.petals, 5, RIM, WIDTH * 0.02f, 0.4f, -2.4f) }

    private fun strands(petals: Int, count: Int, radius: Float, wave: Float, apart: Float, from: Float): List<Strand> =
        (0 until count).flatMap { i -> listOf(1, -1).map { way -> Strand(petals * way, radius, wave, i * PI.toFloat() * apart, from) } }

    companion object {
        private const val KEPT = 16

        /** The page's cards and the story draw the same few seals; a picture of one is made off the main thread. */
        private val cuts = object : LinkedHashMap<SealSpec, SealCut>(KEPT, 0.75f, true) {
            override fun removeEldestEntry(eldest: MutableMap.MutableEntry<SealSpec, SealCut>) = size > KEPT
        }

        fun of(seal: SealSpec): SealCut = synchronized(cuts) { cuts.getOrPut(seal) { SealCut(seal) } }
    }
}

/** One wavy line around the centre. */
private class Strand(petals: Int, radius: Float, wave: Float, phase: Float, from: Float) {
    private val steps = maxOf(STEPS_MIN, abs(petals) * STEPS_PER_PETAL)
    private val points = FloatArray((steps + 1) * 2).also { points ->
        for (i in 0..steps) {
            val a = 2f * PI.toFloat() * i / steps
            val r = radius + wave * sin(petals * a + phase)
            points[i * 2] = r * cos(a + from)
            points[i * 2 + 1] = r * sin(a + from)
        }
    }
    private val whole: Path by lazy { Path().also { trace(it, 1f) } }

    /** The first [part] of the line. Below 1 it is only good until the next call. */
    fun upTo(part: Float): Path = if (part >= 1f) whole else Partial.also {
        it.rewind()
        trace(it, part)
    }

    /** Curves through the middles of the steps: smooth at any size with few points. */
    private fun trace(path: Path, part: Float) {
        val end = steps * part.coerceIn(0f, 1f)
        path.moveTo(points[0], points[1])
        for (i in 1..end.toInt()) {
            val x = points[i * 2]
            val y = points[i * 2 + 1]
            if (i < steps) path.quadraticTo(x, y, (x + points[i * 2 + 2]) / 2f, (y + points[i * 2 + 3]) / 2f) else path.lineTo(x, y)
        }
    }

    private companion object {
        /** Drawing only happens on the main thread, and a canvas takes its own copy of a path. */
        val Partial = Path()
    }
}

private fun easeOut(t: Float): Float = 1f - (1f - t).pow(3)
