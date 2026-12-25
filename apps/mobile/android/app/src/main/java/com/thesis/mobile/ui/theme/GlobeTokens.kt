package com.thesis.mobile.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Colours of the Thesis seal, the same as in branding/scripts/generate_seal_icons.py. */
object SealTokens {
    val gold: Array<Pair<Float, Color>> = arrayOf(0f to Color(0xFFFFF0C9), 0.45f to Color(0xFFE3BE78), 1f to Color(0xFFA97A36))
    val letter: Color = Color(0xFFFFE9B8)
}

/** Colours, measures and timing of the plasma globe on the Deep Dive waiting screen. */
object GlobeTokens {
    // ---- One arc of light is drawn four times, from a wide amber glow to a thin cream line.
    class Pass(val width: Float, val alpha: Float, val color: Color)
    val passes: List<Pass> = listOf(
        Pass(15f, 0.05f, Color(0xFFC27A1E)),
        Pass(6.4f, 0.13f, Color(0xFFDE9A35)),
        Pass(2.6f, 0.5f, Color(0xFFF2C468)),
        Pass(1.05f, 0.95f, Color(0xFFFFF3D6)),
    )

    // ---- Round lights
    val hot: Array<Pair<Float, Color>> = arrayOf(
        0f to Color(0xFFFFF8E4), 0.18f to Color(0xB3FFDE96), 0.5f to Color(0x2EDE9630), 1f to Color(0x00B46414),
    )
    val haze: Array<Pair<Float, Color>> = arrayOf(0f to Color(0x80D69234), 0.5f to Color(0x29A05C18), 1f to Color(0x00783C0A))

    // ---- The glass
    val inside: Array<Pair<Float, Color>> = arrayOf(
        0f to Color(0xFF2A1A08), 0.55f to Color(0xFF140D06), 0.88f to Color(0xFF0D0905), 1f to Color(0xFF1E1408),
    )
    val rim: Array<Pair<Float, Color>> = arrayOf(0.8f to Color(0x00E3BE78), 0.96f to Color(0x1AE3BE78), 1f to Color(0x6BFFE2A8))
    val edge: Color = Color(0x8CFFECC4)
    val shine: Color = Color(0x4DFFFAEC)
    val glint: Color = Color(0x52FFF0CE)
    val bead: Array<Pair<Float, Color>> = arrayOf(0f to Color(0xFFFFFBEF), 0.45f to Color(0xFFF3D08A), 1f to Color(0xFF9C6A27))

    // ---- Measures: the globe takes this share of the width, up to a largest size.
    const val SHARE = 0.74f
    val largest: Dp = 320.dp

    // ---- Timing, in milliseconds
    const val SWITCH_ON = 700
    /** The light gathers, the ring is engraved and the letter comes up. */
    const val TO_SEAL = 1900
    /** How long a finished build keeps its screen, so that the seal is seen before the report opens. */
    const val SEAL_SHOWN = TO_SEAL + 400
}
