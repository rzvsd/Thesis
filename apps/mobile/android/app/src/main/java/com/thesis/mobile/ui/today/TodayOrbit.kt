package com.thesis.mobile.ui.today

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/*
 * Where the companies stand in the story's orbit drawing: sizes in, places out. Pure, so a test can hold it to its one
 * promise: no name lies on another name, on a disc or outside the drawing.
 */

/** A company's place: its ring's [radius], its [angle] on it, and the box of its name. */
internal data class OrbitPlace(val radius: Float, val angle: Float, val disc: Offset, val name: Rect)

/**
 * Places one disc of radius [disc] for each of [names] (the size of each name) on its own ring, the first one nearest
 * to the middle of [area]. [middle] is the room of the dot in the middle and its word; [gap] stays free between things.
 */
internal fun placeOrbit(area: Size, disc: Float, names: List<Size>, middle: Size, gap: Float, widest: Float): List<OrbitPlace> {
    val centre = Offset(area.width / 2, area.height / 2)
    val outer = min(widest, min(area.width / 2 - disc - gap, area.height / 2 - disc - gap))
    val inner = max(outer * INNER, middle.height / 2 + disc + gap)
    val taken = mutableListOf(Rect(centre, 0f).inflate(gap).let { Rect(centre.x - middle.width / 2, centre.y - middle.height / 2, centre.x + middle.width / 2, centre.y + middle.height / 2) })
    return names.mapIndexed { i, name ->
        val radius = if (names.size == 1) max(inner, outer * ALONE) else inner + (outer - inner) * i / (names.size - 1)
        val wanted = Angles[i % Angles.size]
        val best = candidates(wanted).flatMap { angle ->
            val at = centre + Offset(radius * cos(angle), radius * sin(angle))
            listOf(sin(angle) < 0, sin(angle) >= 0).mapIndexed { flipped, above ->
                val top = if (above) at.y - disc - gap - name.height else at.y + disc + gap
                val left = (at.x - name.width / 2).coerceIn(0f, max(0f, area.width - name.width))
                val box = Rect(left, top, left + name.width, top + name.height)
                val round = Rect(at, disc)
                val lost = (taken.sumOf { (overlap(it.inflate(gap), box) + overlap(it.inflate(gap), round)).toDouble() }.toFloat() +
                    max(0f, -top) * name.width + max(0f, box.bottom - area.height) * name.width)
                val moved = abs(angle - wanted) + flipped * FLIP + abs(left - (at.x - name.width / 2)) / max(1f, name.width)
                OrbitPlace(radius, angle, at, box) to lost * COLLISION + moved
            }
        }.minBy { it.second }.first
        taken += best.name
        taken += Rect(best.disc, disc)
        best
    }
}

/** Where the discs like to stand, so that four of them balance; then every place around the ring. */
private val Angles = floatArrayOf(-2.25f, -0.62f, 2.6f, 0.72f)
private const val INNER = 0.41f
private const val ALONE = 0.7f
private const val FLIP = 0.4f
private const val COLLISION = 100f
private const val STEPS = 72

private fun candidates(wanted: Float): List<Float> = (0 until STEPS).map { wanted + (it - STEPS / 2) * 2 * PI.toFloat() / STEPS }

private fun overlap(a: Rect, b: Rect): Float =
    max(0f, min(a.right, b.right) - max(a.left, b.left)) * max(0f, min(a.bottom, b.bottom) - max(a.top, b.top))
