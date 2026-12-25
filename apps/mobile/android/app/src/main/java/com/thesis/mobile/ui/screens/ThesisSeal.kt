package com.thesis.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import com.thesis.mobile.ui.theme.SealTokens
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.sin

/*
 * The Thesis seal: a ring engraved like the one on a share certificate, with a serif T in it. The launcher icon and the
 * opening screen show the same seal from files that branding/scripts/generate_seal_icons.py draws: change both together.
 */

/** The seal, as large as [modifier] makes it. Decorative: give it a description where it stands alone. */
@Composable
internal fun ThesisSeal(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val radius = size.minDimension / 2f * SealShape.RIM / SealShape.OUTER
        drawThesisRing(center, radius)
        drawThesisLetter(center, radius)
    }
}

/** The engraved ring, [radius] px from [center] to the middle of its outer rim. */
internal fun DrawScope.drawThesisRing(center: Offset, radius: Float) = atSeal(center, radius) {
    drawPath(SealShape.strands, SealShape.gold, style = SealShape.Fine)
    drawCircle(SealShape.gold, SealShape.RIM, Offset.Zero, style = SealShape.Rim)
    drawCircle(SealShape.gold, SealShape.HOLE, Offset.Zero, style = SealShape.Rim)
}

/** The T in the middle of a ring of the same [radius]. */
internal fun DrawScope.drawThesisLetter(center: Offset, radius: Float, alpha: Float = 1f) = atSeal(center, radius) {
    drawPath(SealShape.letter, SealTokens.letter, alpha)
}

/** The ring as a picture, for a screen that shows it moving: its thousands of short lines are then drawn once. */
internal fun thesisRingPicture(radius: Float, density: Density): ImageBitmap {
    val side = ceil(2f * radius * SealShape.OUTER / SealShape.RIM).toInt().coerceAtLeast(1)
    val picture = ImageBitmap(side, side)
    CanvasDrawScope().draw(density, LayoutDirection.Ltr, Canvas(picture), Size(side.toFloat(), side.toFloat())) {
        drawThesisRing(Offset(side / 2f, side / 2f), radius)
    }
    return picture
}

private inline fun DrawScope.atSeal(center: Offset, radius: Float, draw: DrawScope.() -> Unit) = withTransform({
    translate(center.x, center.y)
    scale(radius / SealShape.RIM, radius / SealShape.RIM, Offset.Zero)
}, draw)

/** The shapes, around (0, 0), in units of 1/1024 of the visible launcher icon. */
private object SealShape {
    const val RIM = 432f
    const val HOLE = 300f
    /** The outside of the outer rim. */
    const val OUTER = 438f
    private const val WAVE = 56f
    private const val PETALS = 12
    private const val STRANDS = 10
    private const val STEPS = 720

    val Fine = Stroke(7f, join = StrokeJoin.Round)
    val Rim = Stroke(12f)
    val gold = Brush.linearGradient(*SealTokens.gold, start = Offset(-312f, -432f), end = Offset(308f, 448f))

    val strands: Path by lazy {
        Path().apply {
            for (strand in 0 until STRANDS) {
                for (i in 0 until STEPS) {
                    val a = 2 * PI * i / STEPS
                    val r = (RIM + HOLE) / 2 + WAVE * cos(PETALS * a + 2 * PI * strand / STRANDS)
                    val x = (r * cos(a)).toFloat()
                    val y = (r * sin(a)).toFloat()
                    if (i == 0) moveTo(x, y) else lineTo(x, y)
                }
                close()
            }
        }
    }

    /** The T of Newsreader Medium, a little bolder: its stem, then its arms, in the font's units. */
    val letter: Path by lazy {
        val stem = intArrayOf(560, 1331, 812, 1331, 812, 98, 973, 47, 973, -13, 399, -13, 399, 47, 560, 98)
        val arms = intArrayOf(
            1228, 1278, 138, 1278, 272, 1317, 91, 953, 25, 967, 76, 1454, 114, 1454, 274, 1348,
            162, 1371, 1205, 1371, 1100, 1348, 1260, 1454, 1298, 1454, 1349, 967, 1283, 953, 1103, 1317,
        )
        Path().apply {
            for (part in listOf(stem, arms)) {
                for (i in part.indices step 2) {
                    val x = part[i] * SCALE - 160.19f
                    val y = 168f - part[i + 1] * SCALE
                    if (i == 0) moveTo(x, y) else lineTo(x, y)
                }
                close()
            }
        }
    }
    private const val SCALE = 0.23317f
}
