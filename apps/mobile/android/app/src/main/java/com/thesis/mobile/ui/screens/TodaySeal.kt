package com.thesis.mobile.ui.screens

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import com.thesis.mobile.ui.today.SealSpec
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** The ring around a seal: none, a dashed one for results still to come, or a new engraved one, [share] of it cut. */
internal sealed interface SealEdge {
    data object None : SealEdge
    data object Waiting : SealEdge
    data class New(val share: Float) : SealEdge
}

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
    // A large seal has finer lines, not thicker ones, and enough points for its waves to stay round.
    val hair = Stroke(min(diameter * 0.0041f, density))
    val points = max(POINTS, (diameter / density).toInt())
    seal.growth.forEachIndexed { q, growth ->
        val part = easeOut((turn * 1.7f - q * 0.1f).coerceIn(0f, 1f))
        if (growth == null || part <= 0f) return@forEachIndexed
        val radius = diameter * (0.2f + q * 0.033f)
        val wave = diameter * (0.004f + 0.046f * sqrt(growth.coerceIn(0.0, 100.0).toFloat() / 100f))
        for (strand in 0 until 3) for (way in intArrayOf(1, -1)) {
            drawPath(ring(center, radius, wave, seal.petals * way, strand * PI.toFloat() * 0.67f, q * 0.13f, part, points), color, alpha, hair)
        }
    }
    val rim = diameter * 0.468f
    when (edge) {
        SealEdge.None -> Unit
        SealEdge.Waiting -> drawCircle(
            color, rim, center, alpha,
            Stroke(diameter * 0.007f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(diameter * 0.015f, diameter * 0.026f))),
        )
        is SealEdge.New -> for (strand in 0 until 5) for (way in intArrayOf(1, -1)) {
            drawPath(ring(center, rim, diameter * 0.02f, seal.petals * way, strand * PI.toFloat() * 0.4f, -2.4f, edge.share, points), color, alpha, hair)
        }
    }
}

private const val POINTS = 150

private fun ring(center: Offset, radius: Float, wave: Float, petals: Int, phase: Float, from: Float, part: Float, points: Int) = Path().apply {
    val end = 2f * PI.toFloat() * part.coerceIn(0f, 1f)
    for (i in 0..points) {
        val a = end * i / points
        val r = radius + wave * sin(petals * a + phase)
        val x = center.x + r * cos(a + from)
        val y = center.y + r * sin(a + from)
        if (i == 0) moveTo(x, y) else lineTo(x, y)
    }
}

private fun easeOut(t: Float): Float = 1f - (1f - t).pow(3)
