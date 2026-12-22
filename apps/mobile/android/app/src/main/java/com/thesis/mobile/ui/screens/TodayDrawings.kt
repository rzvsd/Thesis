package com.thesis.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import com.thesis.mobile.ui.theme.TodayColors
import com.thesis.mobile.ui.today.LetterMood

/* The story's simple drawings, in a 350 x 200 box that scales with the card. They only decorate: no semantics. */

private const val W = 350f
private const val H = 200f

private fun DrawScope.box(color: Color, x: Float, y: Float, w: Float, h: Float, r: Float = 8f) =
    drawRoundRect(color, Offset(x, y), Size(w, h), CornerRadius(r))

private fun DrawScope.stroke(color: Color, width: Float, vararg points: Pair<Float, Float>) {
    val path = Path().apply {
        points.forEachIndexed { i, (x, y) -> if (i == 0) moveTo(x, y) else lineTo(x, y) }
    }
    drawPath(path, color, style = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round))
}

@Composable
internal fun StoryDrawing(mood: LetterMood, modifier: Modifier = Modifier) {
    val pale = TodayColors.drawingPale
    val dark = TodayColors.drawingDark
    val white = TodayColors.storyNews.ink
    val ground = TodayColors.storyNews.fill
    Canvas(modifier.aspectRatio(W / H)) {
        scale(size.width / W, size.width / W, pivot = Offset.Zero) {
            when (mood) {
                LetterMood.News -> newspaper(pale, dark, white)
                LetterMood.Results -> results(pale, dark, white)
                LetterMood.Date -> calendarPage(pale, dark, white, ground)
                LetterMood.Quiet -> calmSea(pale, dark, white)
            }
        }
    }
}

private fun DrawScope.newspaper(pale: Color, dark: Color, white: Color) {
    box(pale, 92f, 18f, 190f, 170f, 10f)
    box(white, 68f, 10f, 190f, 178f, 10f)
    box(dark, 86f, 28f, 154f, 20f, 4f)
    box(pale, 86f, 62f, 70f, 62f, 6f)
    listOf(66f, 84f, 102f, 120f).forEach { stroke(dark, 5f, 172f to it, 238f to it) }
    listOf(142f, 160f).forEach { stroke(dark, 5f, 90f to it, 238f to it) }
}

private fun DrawScope.results(pale: Color, dark: Color, white: Color) {
    listOf(56f to 60f, 116f to 84f, 176f to 112f).forEach { (x, h) -> box(pale, x, 180f - h, 44f, h, 6f) }
    box(white, 236f, 30f, 44f, 150f, 6f)
    stroke(dark, 7f, 40f to 184f, 300f to 184f)
    stroke(dark, 6f, 62f to 92f, 138f to 68f, 198f to 42f, 254f to 14f)
}

private fun DrawScope.calendarPage(pale: Color, dark: Color, white: Color, ground: Color) {
    box(white, 85f, 22f, 180f, 166f, 14f)
    box(dark, 85f, 22f, 180f, 42f, 14f)
    box(dark, 85f, 44f, 180f, 20f, 0f)
    listOf(125f, 225f).forEach { stroke(pale, 8f, it to 12f, it to 34f) }
    for (row in 0..2) for (col in 0..4) box(pale, 101f + col * 31f, 80f + row * 34f, 22f, 22f, 5f)
    box(ground, 163f, 114f, 22f, 22f, 5f)
    drawCircle(ground, 24f, Offset(174f, 125f), style = Stroke(5f))
}

private fun DrawScope.calmSea(pale: Color, dark: Color, white: Color) {
    drawCircle(pale, 46f, Offset(175f, 78f))
    box(dark, 30f, 122f, 290f, 66f, 14f)
    stroke(pale, 6f, 140f to 138f, 210f to 138f)
    stroke(pale, 6f, 154f to 154f, 196f to 154f)
    stroke(pale, 6f, 164f to 170f, 186f to 170f)
    // A small sailing boat.
    drawPath(Path().apply { moveTo(262f, 70f); lineTo(262f, 116f); lineTo(232f, 116f); close() }, white)
    drawPath(Path().apply { moveTo(268f, 82f); lineTo(268f, 116f); lineTo(290f, 116f); close() }, pale)
    drawPath(Path().apply { moveTo(226f, 120f); lineTo(298f, 120f); lineTo(286f, 134f); lineTo(238f, 134f); close() }, white)
}

/** The tick of the last card. */
@Composable
internal fun DoneDrawing(modifier: Modifier = Modifier) {
    val gold = TodayColors.storyDates.fill
    val green = TodayColors.storyDone.fill
    Canvas(modifier) {
        scale(size.width / 96f, size.width / 96f, pivot = Offset.Zero) {
            drawCircle(gold, 46f, Offset(48f, 48f))
            stroke(green, 8f, 28f to 50f, 42f to 64f, 69f to 33f)
        }
    }
}
