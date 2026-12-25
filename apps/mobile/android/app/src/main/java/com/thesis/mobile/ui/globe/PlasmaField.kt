package com.thesis.mobile.ui.globe

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** One line of light: [count] points as x, y (in globe radii from the middle) and depth (0 behind, 1 in front). */
internal class PlasmaLine(size: Int) {
    val points = FloatArray(size * 3)
    val count = size
    /** 0 when it is not there. */
    var light = 0f

    fun x(i: Int) = points[i * 3]
    fun y(i: Int) = points[i * 3 + 1]
    fun depth(i: Int) = points[i * 3 + 2]
}

/** An arc from the centre to the glass, the twigs that leave it, and how hard a finger pulls it. */
internal class PlasmaArc {
    val stem = PlasmaLine(PlasmaField.STEM + 1)
    val twigs = List(PlasmaField.TWIGS) { PlasmaLine(PlasmaField.TWIG + 1) }
    var pull = 0f
}

/**
 * The lightning inside the plasma globe, without its drawing. Everything follows from the time: each arc lives a few
 * seconds, drifts over the glass, then goes out and strikes somewhere else. [update] only fills arrays that are kept,
 * so a frame makes no garbage.
 */
internal class PlasmaField {
    val arcs = List(ARCS) { PlasmaArc() }

    private val dir = FloatArray(3)
    private val side = FloatArray(3)
    private val up = FloatArray(3)
    private val from = FloatArray(3)
    private val goal = FloatArray(3)
    private val at = FloatArray(3)

    /** The field at [t] seconds. A finger at ([touchX], [touchY]), in globe radii, pulls with [touch] 0 to 1. */
    fun update(t: Float, touchX: Float = 0f, touchY: Float = 0f, touch: Float = 0f) {
        arcs.forEachIndexed { i, arc -> arc(i, arc, t, touchX, touchY, touch) }
    }

    private fun arc(i: Int, arc: PlasmaArc, t: Float, touchX: Float, touchY: Float, touch: Float) {
        val life = 2.3f + 2.6f * chance(i, 1)
        val turn = (t + 20f) / life + chance(i, 2)
        val k = floor(turn).toInt()
        val age = (turn - k) * life
        val shown = ease(0f, 0.16f, age) * (1f - ease(life - 0.42f, life, age))

        // Where it meets the glass: the arcs share the globe out between them, and drift.
        val h = 1f - 2f * ((i + 0.5f + 0.7f * (chance(i, k, 3) - 0.5f)) / ARCS)
        val a = i * GOLDEN + chance(i, k, 4) * 1.6f + t * 0.1f * (if (chance(i, 9) < 0.5f) -1f else 1f)
        val r = sqrt(max(0f, 1f - h * h))
        dir[0] = r * cos(a) + 0.34f * noise(t * 0.45f, i * 7 + 1)
        dir[1] = h * 0.94f + 0.3f * noise(t * 0.4f, i * 7 + 2) - 0.06f
        dir[2] = r * sin(a) + 0.25f * noise(t * 0.4f, i * 7 + 3)
        unit(dir)
        arc.pull = 0f
        if (touch > 0.01f) {
            val far = sqrt(touchX * touchX + touchY * touchY)
            val m = if (far > 0.97f) 0.97f / far else 1f
            goal[0] = touchX * m
            goal[1] = touchY * m
            goal[2] = sqrt(max(0f, 1f - goal[0] * goal[0] - goal[1] * goal[1]))
            val near = dir[0] * goal[0] + dir[1] * goal[1] + dir[2] * goal[2]
            arc.pull = touch * ease(-0.55f, 0.6f, near) * 0.93f
            for (j in 0..2) dir[j] = mix(dir[j], goal[j] + 0.07f * noise(t * 2.2f, i * 5 + j), arc.pull)
            unit(dir)
        }
        val pull = arc.pull
        arc.stem.light = shown * (1f + 0.7f * exp(-age * 5f)) * (0.86f + 0.14f * noise(t * 7f, i + 80)) * (1f + 0.5f * pull)

        // Two directions across the arc, for its waves.
        if (abs(dir[1]) < 0.9f) cross(dir, 0f, 1f, 0f, side) else cross(dir, 1f, 0f, 0f, side)
        unit(side)
        cross(dir, side[0], side[1], side[2], up)
        val wide = 0.2f * (1f - 0.45f * pull)
        for (s in 0..STEM) {
            stem(i, k, t, wide, s.toFloat() / STEM)
            put(arc.stem, s)
        }

        val twigs = 2 + floor(chance(i, k, 5) * 3f).toInt()
        arc.twigs.forEachIndexed { b, twig ->
            if (b >= twigs) {
                twig.light = 0f
                return@forEachIndexed
            }
            twig.light = arc.stem.light * 0.6f
            stem(i, k, t, wide, 0.5f + 0.36f * chance(i, k, 20 + b))
            at.copyInto(from)
            for (j in 0..2) {
                goal[j] = dir[j] + (chance(i, k * 7 + b, 30 + j) - 0.5f) * (1.05f - 0.5f * pull) + 0.12f * noise(t * 0.9f, i * 50 + b * 4 + j)
            }
            unit(goal)
            for (s in 0..TWIG) {
                val u = s.toFloat() / TWIG
                val sway = 0.11f * sin(PI.toFloat() * u)
                for (j in 0..2) at[j] = mix(from[j], goal[j] * GLASS, u) + sway * noise(u * 3.4f - t * 1.1f + k, i * 90 + b * 9 + j)
                inside(at)
                put(twig, s)
            }
        }
    }

    /** The point [s] 0 to 1 along arc [i], from the bead to the glass, into [at]. Hot gas rises, so arcs bend upwards. */
    private fun stem(i: Int, k: Int, t: Float, wide: Float, s: Float) {
        val bend = max(0f, sin(PI.toFloat() * min(1f, s * 0.94f))).pow(0.8f) * wide
        val u = bend * wave(i, k, t, s, 1)
        val v = bend * wave(i, k, t, s, 2)
        val r = mix(BEAD, GLASS, s)
        for (j in 0..2) at[j] = dir[j] * r + side[j] * u + up[j] * v
        at[1] -= 0.1f * sin(PI.toFloat() * s) * (1f - abs(dir[1]))
        inside(at)
    }

    private fun wave(i: Int, k: Int, t: Float, s: Float, o: Int): Float =
        noise(s * 2.1f - t * 0.62f + k * 13, i * 11 + o) +
            0.42f * noise(s * 5.6f - t * 1.25f + k * 5, i * 11 + o + 3) +
            0.1f * noise(s * 13f - t * 2.6f, i * 11 + o + 6)

    private fun put(line: PlasmaLine, i: Int) {
        line.points[i * 3] = at[0]
        line.points[i * 3 + 1] = at[1]
        line.points[i * 3 + 2] = (at[2] + 1f) / 2f
    }

    companion object {
        const val ARCS = 11
        const val TWIGS = 4
        /** Steps of an arc and of a twig. */
        const val STEM = 40
        const val TWIG = 14
        /** The bead in the middle, and how close to the glass the light goes, in globe radii. */
        const val BEAD = 0.105f
        const val GLASS = 0.985f
        private const val GOLDEN = 2.39996f

        /** A number from 0 to 1 that is always the same for the same [a], [b] and [c]. */
        fun chance(a: Int, b: Int = 0, c: Int = 0): Float {
            var x = ((a + 1) * 374761393) xor ((b + 1) * 668265263) xor ((c + 1) * 2147483640)
            x = (x xor (x ushr 13)) * 1274126177
            return ((x xor (x ushr 16)).toLong() and 0xFFFFFFFFL) / 4294967296f
        }

        /** Smooth noise from -1 to 1 along [x]; [seed] picks the curve. */
        fun noise(x: Float, seed: Int): Float {
            val i = floor(x)
            val f = x - i
            val u = f * f * f * (f * (f * 6f - 15f) + 10f)
            return (chance(i.toInt(), seed) * (1f - u) + chance(i.toInt() + 1, seed) * u) * 2f - 1f
        }

        /** 0 before [a], 1 after [b], and soft at both ends. */
        fun ease(a: Float, b: Float, x: Float): Float {
            val t = ((x - a) / (b - a)).coerceIn(0f, 1f)
            return t * t * (3f - 2f * t)
        }

        fun mix(a: Float, b: Float, u: Float): Float = a + (b - a) * u

        private fun unit(v: FloatArray) {
            val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
            if (l > 0f) for (j in 0..2) v[j] /= l
        }

        private fun inside(v: FloatArray) {
            val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
            if (l > GLASS) for (j in 0..2) v[j] *= GLASS / l
        }

        private fun cross(a: FloatArray, x: Float, y: Float, z: Float, into: FloatArray) {
            into[0] = a[1] * z - a[2] * y
            into[1] = a[2] * x - a[0] * z
            into[2] = a[0] * y - a[1] * x
        }
    }
}
