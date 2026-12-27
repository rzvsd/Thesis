package com.thesis.mobile.ui.theme

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Colours, measures and timing of the screen that sells a Deep Dive: four warning lights and a gold button. */
object OfferTokens {
    /** One kind of light: the lamp's own shading (from its bright spot out), its ring and the glow around it. */
    class Lamp(val bulb: Array<Pair<Float, Color>>, val ring: Color, val glow: Array<Pair<Float, Color>>)

    val passed = Lamp(
        bulb = arrayOf(0f to Color(0xFFFFF6DC), 0.4f to Color(0xFFE6BD72), 1f to Color(0xFF6D4717)),
        ring = Color(0xFFE9C680),
        glow = arrayOf(0f to Color(0xB3E0A850), 0.45f to Color(0x4DE0A850), 1f to Color(0x00E0A850)),
    )
    val failed = Lamp(
        bulb = arrayOf(0f to Color(0xFFFFD9C4), 0.4f to Color(0xFFFF6A48), 1f to Color(0xFFA62413)),
        ring = Color(0xFFFFB29C),
        glow = arrayOf(0f to Color(0xFFFF5238), 0.38f to Color(0xA6FF5238), 0.65f to Color(0x33FF5238), 1f to Color(0x00FF5238)),
    )
    val dark = Lamp(
        bulb = arrayOf(0f to Color(0xFF4A3F2E), 0.4f to Color(0xFF2B2419), 1f to Color(0xFF15110B)),
        ring = Color(0xFF5E5139),
        glow = arrayOf(0f to Color.Transparent, 1f to Color.Transparent),
    )

    /** The soft light behind the row, and the dust in the air. */
    val air: Color = Color(0x2EE0A850)
    val dust: Color = Color(0xFFE8C27C)
    const val DUST_COUNT = 40

    val button: Array<Pair<Float, Color>> = arrayOf(0f to Color(0xFFF6DCA2), 0.6f to Color(0xFFDCAE5F), 1f to Color(0xFFC8954A))
    val onButton: Color = Color(0xFF1B1205)
    val buttonGlow: Color = Color(0x40E0B05A)
    /** The ground, in both themes. */
    val scene: Color = Color(0xFF0A0807)
    /** The card of the one free fact, on [scene]. */
    val fact: Color = Color(0xFF1C1710)
    val question: Color = Color(0xFFFFDF9F)

    val lampRow: Dp = 132.dp
    /** Lamp radii as shares of the space one lamp has. A failed one is larger. */
    const val RING = 0.30f
    const val RING_FAILED = 0.37f
    const val BULB = 0.72f
    const val GLOW_PASSED = 0.78f
    const val GLOW_FAILED = 1.35f
    val lampLargest: Dp = 96.dp
    val buttonHeight: Dp = 56.dp

    // ---- Timing
    /** All four lamps come on one after another, the failed ones last. */
    val switchOn: TweenSpec<Float> = tween(1500, easing = LinearEasing)

    /** A failed lamp breathes slowly, down to [BREATH_LOW] of its light; this is one way. */
    val breath: TweenSpec<Float> = tween(1700, easing = FastOutSlowInEasing)
    const val BREATH_LOW = 0.72f
}
