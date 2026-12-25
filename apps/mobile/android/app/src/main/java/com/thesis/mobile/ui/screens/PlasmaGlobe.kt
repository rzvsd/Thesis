package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.min
import com.thesis.mobile.ui.globe.PlasmaField
import com.thesis.mobile.ui.globe.PlasmaField.Companion.ease
import com.thesis.mobile.ui.globe.PlasmaField.Companion.mix
import com.thesis.mobile.ui.globe.PlasmaField.Companion.noise
import com.thesis.mobile.ui.globe.PlasmaLine
import com.thesis.mobile.ui.theme.GlobeTokens
import com.thesis.mobile.ui.theme.LocalReducedMotion
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What the globe shows: lightning while a build runs, the seal once it is ready, dark glass when it stopped. */
internal enum class GlobeMode { Thinking, Ready, Off }

/**
 * A golden plasma globe, after Nikola Tesla's: arcs of light run from the bead in the middle to the glass, and follow a
 * finger on it. When [mode] turns to Ready the light gathers and becomes the Thesis seal. It says nothing about how far
 * a build is. Under reduced motion it stands still, and the seal is simply there.
 */
@Composable
internal fun PlasmaGlobe(mode: GlobeMode, modifier: Modifier = Modifier) {
    val reduced = LocalReducedMotion.current
    // A screen that opens on a finished or a stopped build shows how that ends, without playing it.
    val power = remember { Animatable(if (mode == GlobeMode.Off || (!reduced && mode == GlobeMode.Thinking)) 0f else 1f) }
    val seal = remember { Animatable(if (mode == GlobeMode.Ready) 1f else 0f) }
    LaunchedEffect(mode, reduced) {
        val on = if (mode == GlobeMode.Off) 0f else 1f
        val end = if (mode == GlobeMode.Ready) 1f else 0f
        if (reduced) {
            power.snapTo(on)
            seal.snapTo(end)
        } else if (mode == GlobeMode.Ready) {
            seal.animateTo(1f, tween(GlobeTokens.TO_SEAL, easing = LinearEasing))
        } else {
            seal.snapTo(end)
            power.animateTo(on, tween(GlobeTokens.SWITCH_ON, easing = LinearEasing))
        }
    }

    val finger = remember { Finger() }
    var seconds by remember { mutableFloatStateOf(STILL) }
    val moves = !reduced && if (mode == GlobeMode.Thinking) true else seal.isRunning || power.isRunning
    LaunchedEffect(moves) {
        if (!moves) return@LaunchedEffect
        val began = seconds
        var first = -1L
        var last = 0L
        while (true) withInfiniteAnimationFrameNanos { now ->
            if (first < 0) first = now else finger.follow((now - last) / NANOS)
            last = now
            seconds = began + (now - first) / NANOS
        }
    }

    BoxWithConstraints(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        val across = min(maxWidth * GlobeTokens.SHARE, GlobeTokens.largest)
        val density = LocalDensity.current
        val radius = with(density) { across.toPx() } / 2f
        val art = remember(radius) { GlobeArt(radius) }
        var ring by remember(radius) { mutableStateOf<ImageBitmap?>(null) }
        LaunchedEffect(radius) { ring = withContext(Dispatchers.Default) { thesisRingPicture(radius, density) } }
        val touch = if (reduced || mode != GlobeMode.Thinking) Modifier else Modifier.pointerInput(radius) {
            awaitEachGesture {
                val down = awaitFirstDown()
                if (!finger.at(down, radius)) return@awaitEachGesture
                // The finger plays with the light, so the page under it does not scroll.
                down.consume()
                try {
                    do {
                        val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id }
                        if (change != null && change.pressed) finger.at(change, radius)
                        change?.consume()
                    } while (change?.pressed == true)
                } finally {
                    finger.down = false
                }
            }
        }
        Canvas(Modifier.size(across).then(touch)) {
            with(art) { draw(seconds, power.value, seal.value, finger, ring) }
        }
    }
}

/** A finger on the glass, in globe radii from the middle. [pull] goes up and down softly. */
internal class Finger {
    var x = 0f
    var y = 0f
    var down = false
    var pull = 0f
        private set

    /** False when the finger is not on the globe. */
    fun at(change: PointerInputChange, radius: Float): Boolean {
        val px = change.position.x / radius - 1f
        val py = change.position.y / radius - 1f
        if (!down && px * px + py * py > 1f) return false
        x = px
        y = py
        down = true
        return true
    }

    fun follow(passed: Float) {
        pull += ((if (down) 1f else 0f) - pull) * min(1f, passed * 9f)
    }
}

/** The picture of a globe [r] px in radius. What does not change is made once; [draw] is called in the draw phase alone. */
internal class GlobeArt(private val r: Float) {
    private val field = PlasmaField()
    private val path = Path()
    private val c = Offset(r, r)

    private val hot = Brush.radialGradient(*GlobeTokens.hot, center = Offset.Zero, radius = UNIT)
    private val haze = Brush.radialGradient(*GlobeTokens.haze, center = Offset.Zero, radius = UNIT)
    private val shine = Brush.radialGradient(listOf(GlobeTokens.shine, GlobeTokens.shine.copy(alpha = 0f)), Offset.Zero, UNIT)
    private val inside = Brush.radialGradient(*GlobeTokens.inside, center = c, radius = r)
    private val rim = Brush.radialGradient(*GlobeTokens.rim, center = c, radius = r)
    private val bead = r * PlasmaField.BEAD
    private val beadGold = Brush.radialGradient(*GlobeTokens.bead, center = c - Offset(bead * 0.35f, bead * 0.4f), radius = bead * 1.5f)

    /** [t] seconds; [power] 0 to 1 switches the light on; [seal] 0 to 1 turns it into the seal; [ring] is its picture. */
    fun DrawScope.draw(t: Float, power: Float, seal: Float, finger: Finger, ring: ImageBitmap?) {
        val gather = ease(0f, 0.34f, seal)
        val live = power * (1f - ease(0.3f, 0.62f, seal))
        val breath = 0.86f + 0.14f * noise(t * 0.9f, 3)
        light(haze, c, r * 2.05f, (0.34f + 0.3f * gather) * breath * mix(0.2f + 0.35f * power, 1f, live))
        drawCircle(inside, r, c)
        for (i in 0 until 5) {
            val drift = Offset(noise(t * 0.22f + i * 9, 20 + i), noise(t * 0.2f + i * 7, 40 + i)) * (r * 0.38f)
            light(haze, c + drift, r * (0.52f + 0.1f * noise(t * 0.3f, 60 + i)), 0.2f * live)
        }
        if (live > 0.01f) lightning(t, live * (1f + 0.5f * gather), finger)

        val core = mix(0.12f, 1f, power) * mix(1f, 2.1f, gather) * (1f - ease(0.5f, 0.86f, seal))
        light(haze, c, r * 0.5f, 0.75f * core * breath)
        light(hot, c, r * 0.27f * (1f + 0.05f * noise(t * 3f, 5)), 0.95f * core)
        drawCircle(beadGold, bead * (1f + 0.03f * noise(t * 2f, 6)), c, alpha = mix(0.45f, 1f, power) * (1f - ease(0.3f, 0.5f, seal)))

        if (seal > 0f) become(seal, ring)
        glass(1f - ease(0.36f, 0.7f, seal))
    }

    private fun DrawScope.lightning(t: Float, power: Float, finger: Finger) {
        field.update(t, finger.x, finger.y, finger.pull)
        field.arcs.forEachIndexed { i, arc ->
            val a = arc.stem.light * power
            if (a < 0.01f) return@forEachIndexed
            line(arc.stem, 1f, a, 0)
            for (twig in arc.twigs) {
                if (twig.light <= 0f) continue
                line(twig, 0.6f, twig.light * power, 1)
                light(hot, twig, twig.count - 1, r * 0.045f, twig.light * power * 0.67f, 0f)
            }
            val end = arc.stem.count - 1
            light(hot, arc.stem, end, r * (0.11f + 0.05f * arc.pull), a * 0.55f, a * 0.3f)
            light(haze, arc.stem, end, r * 0.34f, a * 0.34f, 0f)
            // Light that runs along the arc.
            for (j in 0..1) {
                val s = (t * (0.55f + 0.3f * PlasmaField.chance(i, j, 8)) + PlasmaField.chance(i, j, 9)) % 1f
                light(hot, arc.stem, (s * end).toInt(), r * 0.05f * (1f - 0.4f * s), a * 0.75f * sin(PI.toFloat() * s), 0f)
            }
        }
    }

    /** One line in short pieces, fainter and thinner towards its end and behind the bead. */
    private fun DrawScope.line(line: PlasmaLine, width: Float, light: Float, from: Int) {
        val last = line.count - 1
        for (i in 0 until last step PIECE) {
            val end = min(last, i + PIECE)
            val depth = line.depth(min(last, i + PIECE / 2))
            val along = i.toFloat() / line.count
            path.rewind()
            path.moveTo(c.x + line.x(i) * r, c.y + line.y(i) * r)
            for (q in i + 1..end) path.lineTo(c.x + line.x(q) * r, c.y + line.y(q) * r)
            val a = light * (0.3f + 0.7f * depth) * mix(1.12f, 0.72f, along)
            val w = width * mix(1.1f, 0.6f, along) * (0.6f + 0.4f * depth) * r / DRAWN_AT
            for (p in from until GlobeTokens.passes.size) {
                val pass = GlobeTokens.passes[p]
                val stroke = Stroke(pass.width * w, cap = StrokeCap.Round, join = StrokeJoin.Round)
                drawPath(path, pass.color, (pass.alpha * a).coerceIn(0f, 1f), stroke, blendMode = BlendMode.Plus)
            }
        }
    }

    private fun DrawScope.light(brush: Brush, line: PlasmaLine, i: Int, radius: Float, near: Float, always: Float) =
        light(brush, Offset(c.x + line.x(i) * r, c.y + line.y(i) * r), radius, always + near * line.depth(i))

    private fun DrawScope.light(brush: Brush, at: Offset, radius: Float, alpha: Float) {
        if (alpha <= 0.003f) return
        withTransform({
            translate(at.x, at.y)
            scale(radius / UNIT, radius / UNIT, Offset.Zero)
        }) { drawCircle(brush, UNIT, Offset.Zero, alpha.coerceAtMost(1f), blendMode = BlendMode.Plus) }
    }

    /** The ring is engraved clockwise from the top, with a spark at its end; then the letter comes up. */
    private fun DrawScope.become(seal: Float, ring: ImageBitmap?) {
        val cut = ease(0.36f, 0.82f, seal)
        val sealRadius = r * SEAL
        if (cut > 0f && ring != null) {
            val corner = Offset(r - ring.width / 2f, r - ring.height / 2f)
            withTransform({ scale(SEAL, SEAL, c) }) {
                if (cut >= 1f) {
                    drawImage(ring, corner)
                } else {
                    path.rewind()
                    path.moveTo(c.x, c.y)
                    path.arcTo(Rect(c, r * 1.1f), -90f, 360f * cut, false)
                    path.close()
                    clipPath(path) { drawImage(ring, corner) }
                }
            }
            if (cut < 1f) {
                val a = (-PI / 2 + 2 * PI * cut).toFloat()
                val spark = 0.9f * ease(0f, 0.1f, cut) * (1f - ease(0.9f, 1f, cut))
                light(hot, c + Offset(cos(a), sin(a)) * (r * 0.84f), r * 0.3f, spark)
            }
        }
        val letter = ease(0.56f, 0.86f, seal)
        if (letter > 0f) drawThesisLetter(c, sealRadius, letter)
    }

    private fun DrawScope.glass(alpha: Float) {
        if (alpha <= 0f) return
        drawCircle(rim, r, c, alpha, blendMode = BlendMode.Plus)
        drawCircle(GlobeTokens.edge, r, c, alpha, Stroke(r / 140f))
        withTransform({
            translate(c.x - r * 0.46f, c.y - r * 0.6f)
            rotate(-38f, Offset.Zero)
            scale(r * 0.36f / UNIT, r * 0.13f / UNIT, Offset.Zero)
        }) { drawCircle(shine, UNIT, Offset.Zero, alpha) }
        val inset = r * 0.07f
        drawArc(
            GlobeTokens.glint, 20f, 46f, false, Offset(inset, inset),
            Size(2f * (r - inset), 2f * (r - inset)), alpha,
            Stroke(r * 0.016f, cap = StrokeCap.Round),
        )
    }

    private companion object {
        /** Round lights are drawn at this size and scaled. */
        const val UNIT = 100f
        /** The width of the lines is right for a globe of this radius. */
        const val DRAWN_AT = 150f
        const val PIECE = 5
        /** The seal is a hair smaller than the glass, so that all of it is on the picture. */
        const val SEAL = 0.985f
    }
}

/** The moment that a globe shows when it does not move, in seconds. */
private const val STILL = 3f
private const val NANOS = 1e9f
