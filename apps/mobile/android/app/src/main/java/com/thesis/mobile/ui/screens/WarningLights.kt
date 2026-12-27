package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.drawGlow
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.OfferTokens
import com.thesis.mobile.ui.theme.ThesisSpace
import kotlin.math.min

internal enum class Light { Passed, Failed, Unknown }

/** Where a failed light goes first. A place says nothing about which test failed: the report says that. */
private val FailedPlaces = listOf(2, 0, 3, 1)

/** The four lights for [failed] failed tests and [unknown] tests without numbers. */
internal fun lightsOf(failed: Int, unknown: Int): List<Light> {
    val kinds = FailedPlaces.mapIndexed { i, place ->
        place to when {
            i < failed -> Light.Failed
            i >= OfferPreview.TESTS - unknown -> Light.Unknown
            else -> Light.Passed
        }
    }.toMap()
    return List(OfferPreview.TESTS) { kinds.getValue(it) }
}

/**
 * The report's four tests as four round lamps: gold when a test is passed, red when it fails, dark when the company
 * gives no numbers for it or nothing is known yet ([failed] null). They come on one after another, the red ones last,
 * and a red one then breathes slowly. With reduced motion they are simply on.
 */
@Composable
internal fun WarningLights(failed: Int?, unknown: Int, modifier: Modifier = Modifier) {
    val reduced = LocalReducedMotion.current
    val lights = remember(failed, unknown) { failed?.let { lightsOf(it, unknown) } }
    val power = remember { Animatable(0f) }
    LaunchedEffect(lights, reduced) {
        when {
            lights == null -> power.snapTo(0f)
            reduced -> power.snapTo(1f)
            else -> power.animateTo(1f, OfferTokens.switchOn)
        }
    }
    val breathes = !reduced && lights?.contains(Light.Failed) == true
    val breath = if (breathes) {
        rememberInfiniteTransition(label = "lamps").animateFloat(
            initialValue = 1f,
            targetValue = OfferTokens.BREATH_LOW,
            animationSpec = infiniteRepeatable(OfferTokens.breath, RepeatMode.Reverse),
            label = "breath",
        )
    } else {
        null
    }
    // The order in which they come on: the passed ones from the left, then the failed ones.
    val order = remember(lights) { lights?.indices?.sortedBy { lights[it] == Light.Failed }.orEmpty() }
    val says = DeepDiveOfferCopy.lamps(failed, unknown)
    Canvas(modifier.fillMaxWidth().height(OfferTokens.lampRow).semantics { contentDescription = says }) {
        val space = min(size.width / OfferPreview.TESTS, OfferTokens.lampLargest.toPx())
        val first = center.x - space * (OfferPreview.TESTS - 1) / 2f
        drawGlow(OfferTokens.air, center, size.width * 0.6f, space * OfferTokens.GLOW_FAILED, 1f)
        // Two passes, so that no glow lies over a neighbour's glass.
        for (glass in listOf(false, true)) repeat(OfferPreview.TESTS) { place ->
            val at = Offset(first + space * place, center.y)
            val light = lights?.get(place) ?: Light.Unknown
            val on = if (light == Light.Unknown) 0f else share(power.value, order.indexOf(place))
            if (glass) {
                val ring = space * if (light == Light.Failed) OfferTokens.RING_FAILED else OfferTokens.RING
                if (on < 1f) lamp(OfferTokens.dark, at, ring, 1f)
                if (on > 0f) lamp(lampOf(light), at, ring, on)
            } else if (on > 0f) {
                val failed = light == Light.Failed
                val reach = space * if (failed) OfferTokens.GLOW_FAILED else OfferTokens.GLOW_PASSED
                val strength = on * if (failed) breath?.value ?: 1f else 1f
                drawCircle(Brush.radialGradient(*lampOf(light).glow, center = at, radius = reach), reach, at, alpha = strength)
            }
        }
    }
}

private fun lampOf(light: Light): OfferTokens.Lamp = when (light) {
    Light.Passed -> OfferTokens.passed
    Light.Failed -> OfferTokens.failed
    Light.Unknown -> OfferTokens.dark
}

/** How far the lamp that comes on as number [turn] is, at [power] 0 to 1 of the whole row. */
private fun share(power: Float, turn: Int): Float {
    val x = (power * OfferPreview.TESTS - turn).coerceIn(0f, 1f)
    return x * x * (3f - 2f * x)
}

private fun DrawScope.lamp(lamp: OfferTokens.Lamp, at: Offset, ring: Float, alpha: Float) {
    val hair = ThesisSpace.border.toPx()
    val dots = PathEffect.dashPathEffect(floatArrayOf(hair, hair * 5f))
    drawCircle(lamp.ring, ring * 1.18f, at, alpha * 0.5f, Stroke(hair, pathEffect = dots))
    drawCircle(lamp.ring, ring, at, alpha * 0.85f, Stroke(hair * 1.2f))
    val bulb = ring * OfferTokens.BULB
    val bright = Offset(at.x - bulb * 0.3f, at.y - bulb * 0.36f)
    drawCircle(Brush.radialGradient(*lamp.bulb, center = bright, radius = bulb * 1.35f), bulb, at, alpha)
}
