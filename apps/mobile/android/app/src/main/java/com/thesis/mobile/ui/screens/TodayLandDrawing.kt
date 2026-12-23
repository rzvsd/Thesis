package com.thesis.mobile.ui.screens

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.util.lerp
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.theme.LandLook
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.theme.LandType
import com.thesis.mobile.ui.theme.ThesisPalette
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.today.LandNameRows
import com.thesis.mobile.ui.today.LandScene
import com.thesis.mobile.ui.today.LandSky
import com.thesis.mobile.ui.today.TodayLand
import com.thesis.mobile.ui.today.settling
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * The picture of the landscape for one [scene] and one size. What does not change while the land moves (the ranges, the
 * sky, the measured words) is made once and kept, so a frame only moves it. [draw] is called in the draw phase alone.
 */
internal class LandArt(
    val scene: LandScene,
    private val size: Size,
    private val look: LandLook,
    private val palette: ThesisPalette,
    private val density: Density,
    private val measurer: TextMeasurer,
) {
    private fun px(dp: Dp): Float = with(density) { dp.toPx() }

    private val w = size.width
    private val h = size.height
    private val step = px(LandSize.step)
    private val beadX = w * LandSize.BEAD
    /** How much larger than normal the words on the picture are. */
    private val large = min(density.fontScale, ThesisType.MAX_DISPLAY_SCALE)

    // ---- Heights, from the bottom up: numbers, months, ground
    private val numberBase = h - px(LandSize.rulerFoot)
    /** A whole pixel, so that the edge taken away there is taken away completely. */
    private val groundEnd = floor(numberBase - px(LandSize.capHeight) * large)
    private val amp = FloatArray(LandScene.LANES) { h * LandSize.rise[it] }
    private val before = beadX / step
    private val after = (w - beadX) / step

    private val reliefs = List(LandScene.LANES) { lane ->
        LandRelief(
            scene, lane, amp[lane], groundEnd - h * LandSize.horizon[lane], look,
            // A little more than the bead can reach, for the pull past both ends.
            days = -before - SPARE..TodayLand.AHEAD + after + SPARE, density,
        )
    }

    fun dayAt(x: Float, at: Float): Float = at + (x - beadX) / step

    private fun xOf(day: Float, at: Float): Float = beadX + (day - at) * step

    private fun risen(lane: Int, rise: Float): Float = settling(rise * 1.6f - lane * 0.22f)

    private fun horizon(lane: Int, lift: Float): Float =
        h * LandSize.horizon[lane] + lift * (LandScene.LANES - 1 - lane) * px(LandSize.parallax)

    /** A range comes up from under the ground, and its hills grow as it does. */
    private fun growth(up: Float): Float = lerp(SEED, 1f, up)

    private fun sunk(lane: Int, up: Float): Float = (1f - up) * (groundEnd - h * LandSize.horizon[lane] + amp[lane] * SEED * 1.1f)

    /** The skyline: the highest of the three ranges at [day]. */
    private fun skyline(day: Float, rise: Float, lift: Float): Float {
        var top = h
        for (lane in 0 until LandScene.LANES) {
            val up = risen(lane, rise)
            top = min(top, horizon(lane, lift) + sunk(lane, up) - scene.height(lane, day) * amp[lane] * growth(up))
        }
        return top
    }

    // ---- Everything

    /**
     * The land with the day [at] under the bead. [rise] 0 to 1 brings the ranges up, [lift] 0 to 1 shifts them against each
     * other while the page scrolls. Returns the middle of the bead.
     */
    fun draw(scope: DrawScope, at: Float, rise: Float, lift: Float): Offset = with(scope) {
        val beadY = skyline(at, rise, lift) - px(LandSize.beadLift)
        val canvas = drawContext.canvas
        // Sky and hills go on a layer of their own, no larger than they are: their edges are then taken away, not
        // painted over, and whatever the page has behind them shows through.
        canvas.save()
        canvas.clipRect(0f, 0f, w, groundEnd)
        canvas.saveLayer(Rect(0f, 0f, w, groundEnd), layer)
        drawSky(rise, lift)
        for (lane in 0 until LandScene.LANES) {
            val up = risen(lane, rise)
            if (up <= 0f) continue
            canvas.save()
            canvas.translate(beadX - at * step, horizon(lane, lift) + sunk(lane, up))
            canvas.scale(1f, growth(up))
            reliefs[lane].draw(canvas, at - before, at + after)
            canvas.restore()
        }
        for (fade in fades) drawRect(fade.brush, fade.at, fade.size, blendMode = BlendMode.DstOut)
        canvas.restore()
        canvas.restore()
        val named = (rise * 3f - 2f).coerceIn(0f, 1f)
        val beaded = (rise * 3f - 1.7f).coerceIn(0f, 1f)
        placeNames(at, rise, lift)
        if (named > 0f) drawLeaders(named)
        drawRuler(at)
        translate(beadX, beadY) {
            // Its light falls on the hills and behind the words, never over them.
            if (beaded > 0f) drawCircle(shine, px(LandSize.beadGlow), Offset.Zero, beaded)
        }
        if (named > 0f) drawNames(named)
        translate(beadX, beadY) { if (beaded > 0f) drawBead(lineEnd - beadY, beaded) }
        Offset(beadX, beadY)
    }

    private val layer = Paint()
    /** A strip along one edge that takes away what is under it, fully at the edge itself. */
    private class Fade(val at: Offset, val size: Size, val brush: Brush)

    private val fades = listOf(
        px(LandSize.fadeLeft).let { Fade(Offset.Zero, Size(it, groundEnd), Brush.horizontalGradient(EDGE, 0f, it)) },
        px(LandSize.fadeRight).let { Fade(Offset(w - it, 0f), Size(it, groundEnd), Brush.horizontalGradient(EDGE, w, w - it)) },
        px(LandSize.fadeTop).let { Fade(Offset.Zero, Size(w, it), Brush.verticalGradient(EDGE, 0f, it)) },
        (h * LandSize.FADE_GROUND).let { Fade(Offset(0f, groundEnd - it), Size(w, it), Brush.verticalGradient(EDGE, groundEnd, groundEnd - it)) },
    )

    // ---- Sky

    private val colors = look.sky(scene.sky)
    private val skyFoot = h * LandSize.SKY
    private val sky = Brush.verticalGradient(
        0f to colors.high.copy(alpha = 0f), 0.62f to colors.high.copy(alpha = 0.85f), 1f to colors.low.copy(alpha = colors.lowAlpha),
        endY = skyFoot,
    )
    private val isNight = scene.sky == LandSky.Night
    private val discR = px(if (isNight) LandSize.moon else LandSize.sun)
    private val disc = when (scene.sky) {
        LandSky.Morning -> Offset(w * 0.6f, h * 0.37f)
        LandSky.Afternoon -> Offset(w * 0.7f, h * 0.25f)
        LandSky.Night -> Offset(w * 0.6f, h * 0.22f)
    }
    private val glowR = discR * 3.4f
    private val glowAlpha = if (isNight) look.moonGlow else look.sunGlow
    private val glow = Brush.radialGradient(
        0.6f / 3.4f to look.glow.copy(alpha = glowAlpha), 1f to look.glow.copy(alpha = 0f),
        center = disc, radius = glowR,
    )
    private val moon: Path? = if (!isNight) null else Path().apply {
        val full = Path().apply { addOval(Rect(disc, discR)) }
        val bite = Path().apply { addOval(Rect(disc + Offset(discR * 0.5f, -discR * 0.28f), discR * 0.95f)) }
        op(full, bite, PathOperation.Difference)
    }

    private fun DrawScope.drawSky(rise: Float, lift: Float) {
        drawRect(sky, size = Size(w, skyFoot), alpha = (rise * 3f).coerceIn(0f, 1f))
        val alpha = (rise * 1.5f).coerceIn(0f, 1f)
        withTransform({ translate(top = lift * 2f * px(LandSize.parallax)) }) {
            drawRect(glow, disc - Offset(glowR, glowR), Size(glowR * 2f, glowR * 2f), alpha)
            if (moon != null) {
                drawPath(moon, look.disc, alpha)
                for (i in STARS.indices step 2) drawCircle(look.disc, px(LandSize.star), Offset(w * STARS[i], h * STARS[i + 1]), alpha)
            } else {
                var y = -discR
                while (y <= discR) {
                    val half = sqrt(discR * discR - y * y)
                    drawLine(look.disc, disc + Offset(-half, y), disc + Offset(half, y), px(LandSize.leader), alpha = alpha)
                    y += px(LandSize.sunLine)
                }
                drawCircle(look.disc, discR, disc, alpha, Stroke(px(LandSize.leader) * 1.6f))
            }
        }
    }

    // ---- Names

    val names = LandNameRows(scene.names.size)
    private val nameLayouts = scene.names.map { name ->
        measure(name.text, LandType.name, Constraints(maxWidth = min(px(LandSize.nameMax) * large, w / 2f).toInt()))
    }
    private val nameX = FloatArray(scene.names.size)
    private val textX = FloatArray(scene.names.size)
    private val nameFoot = FloatArray(scene.names.size)
    private val nameLeaves = BooleanArray(scene.names.size)
    private val nameHalf = FloatArray(scene.names.size) { nameLayouts[it].size.width / 2f + px(LandSize.rulerFoot) }
    private val halo = Stroke(px(LandSize.halo), join = StrokeJoin.Round)
    private val dash = PathEffect.dashPathEffect(floatArrayOf(px(LandSize.leaderDash), px(LandSize.leaderDash)))

    private fun placeNames(at: Float, rise: Float, lift: Float) {
        val edge = px(LandSize.edge)
        for (i in scene.names.indices) {
            val name = scene.names[i]
            // The name of a date that lasts stays in view as long as a part of its ridge does.
            val x = xOf((name.from + name.to) / 2f, at)
                .coerceAtLeast(min(edge * 2f, xOf(name.to.toFloat(), at)))
                .coerceAtMost(max(w - edge * 2f, xOf(name.from.toFloat(), at)))
            nameX[i] = x
            textX[i] = x.coerceIn(nameHalf[i], w - nameHalf[i])
            nameLeaves[i] = min(x, w - x) < edge * NEAR_EDGE
            nameFoot[i] = if (x < edge || x > w - edge) Float.NaN else skyline(dayAt(x, at), rise, lift)
        }
        val gap = px(LandSize.beadLift)
        names.aim(
            textX, nameHalf, nameFoot, nameLeaves,
            gap = px(LandSize.nameGap) + (large - 1f) * gap, row = px(LandSize.nameRow) * large,
        )
    }

    /** The lines from the hills up to their names, and the halos that keep these lines and the sun out of the words. */
    private fun DrawScope.drawLeaders(shown: Float) {
        val gap = px(LandSize.beadLift)
        for (i in scene.names.indices) {
            if (names.isOut(i)) continue
            val name = scene.names[i]
            // A lifted name's leader starts lower, or a speck of it would show between the two names.
            val lifted = (-names.offset(i) - px(LandSize.nameGap)).coerceIn(0f, gap)
            val bead = if (abs(nameX[i] - beadX) < px(LandSize.bead) * 1.4f) px(LandSize.bead) * 2f else 0f
            drawLine(
                look.lanes[name.lane], Offset(nameX[i], nameFoot[i] - bead),
                Offset(nameX[i], min(nameFoot[i] + names.offset(i) + gap + lifted, nameFoot[i] - bead)),
                px(LandSize.leader), pathEffect = if (name.expected) dash else null, alpha = 0.8f * shown * nameAlpha(i),
            )
        }
        for (i in scene.names.indices) {
            if (names.isOut(i)) continue
            drawText(nameLayouts[i], behind(textX[i], nameFoot[i] + names.offset(i)), corner(i), shown * nameAlpha(i), drawStyle = halo)
        }
    }

    private fun DrawScope.drawNames(shown: Float) {
        for (i in scene.names.indices) {
            if (!names.isOut(i)) drawText(nameLayouts[i], look.lanes[scene.names[i].lane], corner(i), shown * nameAlpha(i))
        }
    }

    private fun corner(i: Int): Offset =
        Offset(textX[i] - nameLayouts[i].size.width / 2f, nameFoot[i] + names.offset(i) - nameLayouts[i].firstBaseline)

    /** A name fades when it has no place; one thrown over the edge faster than that is gone when it gets there. */
    private fun nameAlpha(i: Int): Float =
        names.presence(i) * ((min(nameX[i], w - nameX[i]) / px(LandSize.edge) - 1f) / (NEAR_EDGE - 1f)).coerceIn(0f, 1f)

    /** The colour of the sky around a word: its halo hides the lines behind it, and is not seen itself. */
    private fun behind(x: Float, y: Float): Color {
        val high = (y / skyFoot / 0.62f).coerceIn(0f, 1f)
        val near = 1f - ((Offset(x, y) - disc).getDistance() / glowR).coerceIn(0f, 1f)
        val air = lerp(look.ground, colors.high.copy(alpha = 0.85f).compositeOver(look.ground), high)
        return lerp(air, look.glow, near * glowAlpha)
    }

    // ---- Ruler

    private class RulerDay(val number: Int, val weekend: Boolean, val month: String?)

    private val rulerDays = HashMap<Int, RulerDay>()
    private val quiet = HashMap<Int, TextLayoutResult>()
    private val busy = HashMap<Int, TextLayoutResult>()
    private val under = HashMap<Int, TextLayoutResult>()
    private val months = HashMap<String, TextLayoutResult>()

    private fun rulerDay(day: Int): RulerDay = rulerDays.getOrPut(day) {
        val date = scene.date(day)
        RulerDay(date.dayOfMonth, scene.isWeekend(day), if (date.dayOfMonth == 1) TodayPageCopy.month(date) else null)
    }

    private fun DrawScope.drawRuler(at: Float) {
        for (d in floor(at - before).toInt()..floor(at + after).toInt() + 1) {
            val x = xOf(d.toFloat(), at)
            val edge = (min(x, w - x) / px(LandSize.fadeLeft)).coerceIn(0f, 1f)
            if (edge == 0f) continue
            val day = rulerDay(d)
            val alpha = edge * if (d < 0) 0.6f else 1f
            val near = (1f - abs(d - at) * 1.4f).coerceIn(0f, 1f)
            // The number under the bead grows and turns gold; halfway the two weights change over.
            val gold = ((near - 0.25f) * 2f).coerceIn(0f, 1f)
            if (gold < 1f) {
                if (day.weekend) {
                    drawCircle(palette.muted, px(LandSize.weekendDot), Offset(x, numberBase - px(LandSize.rulerFoot) * large * 0.75f), alpha * (1f - gold * 3f).coerceAtLeast(0f))
                } else {
                    val strong = d in scene.busy
                    val layout = (if (strong) busy else quiet).getOrPut(day.number) { measure(day.number.toString(), if (strong) LandType.dayBusy else LandType.day) }
                    number(layout, x, lerp(1f, GROWN, near), if (strong) palette.ink else palette.muted, alpha * (1f - gold))
                }
            }
            if (gold > 0f) {
                val layout = under.getOrPut(day.number) { measure(day.number.toString(), LandType.dayUnderBead) }
                number(layout, x, lerp(1f / GROWN, 1f, near), look.lanes[LandScene.COMPANIES], alpha * gold)
            }
            if (d == 0) drawCircle(look.lanes[LandScene.COMPANIES], px(LandSize.todayDot), Offset(x, h - px(LandSize.todayDot)), alpha)
            day.month?.let { month ->
                val layout = months.getOrPut(month) { measure(month, LandType.month) }
                val top = groundEnd - px(LandSize.weekendDot) * 4f
                drawText(layout, palette.muted, Offset(x - layout.size.width / 2f, top - layout.firstBaseline), alpha)
            }
        }
    }

    private fun DrawScope.number(layout: TextLayoutResult, x: Float, scale: Float, color: Color, alpha: Float) {
        withTransform({ scale(scale, scale, Offset(x, numberBase)) }) {
            drawText(layout, color, Offset(x - layout.size.width / 2f, numberBase - layout.firstBaseline), alpha)
        }
    }

    // ---- Bead

    private val lineEnd = groundEnd - px(LandSize.beadLift)
    private val gold = look.lanes[LandScene.COMPANIES]
    private val meridian = Brush.verticalGradient(listOf(gold.copy(alpha = 0.95f), gold.copy(alpha = 0.25f)), 0f, h * 0.6f)
    private val shine = Brush.radialGradient(
        2f / 24f to look.beadGlow.copy(alpha = look.beadGlowAlpha), 1f to look.beadGlow.copy(alpha = 0f),
        center = Offset.Zero, radius = px(LandSize.beadGlow),
    )
    private val ball = Brush.radialGradient(
        0.07f to LandLook.beadLight, 0.45f to LandLook.beadBody, 1f to LandLook.beadShade,
        center = Offset(-0.36f, -0.4f) * px(LandSize.bead), radius = px(LandSize.bead) * 1.36f,
    )

    /** The bead at the origin, and its line down to the ruler. It stands still; the ground lifts it. */
    private fun DrawScope.drawBead(foot: Float, alpha: Float) {
        if (foot > 0f) drawRect(meridian, Offset(-px(LandSize.meridian) / 2f, 0f), Size(px(LandSize.meridian), foot), alpha)
        drawCircle(ball, px(LandSize.bead), Offset.Zero, alpha)
    }

    private fun measure(text: String, style: TextStyle, constraints: Constraints = Constraints()): TextLayoutResult =
        measurer.measure(text, ThesisType.cappedFor(style, density), TextOverflow.Ellipsis, softWrap = false, maxLines = 1, constraints = constraints, density = density)

    private companion object {
        /** Days drawn beyond both ends of the land, for the pull past them. */
        const val SPARE = 8f
        /** A name this close to the side (in [LandSize.edge]) gives up its place. */
        const val NEAR_EDGE = 1.6f
        /** How high the hills are when their range starts to come up. */
        const val SEED = 0.4f
        /** The number under the bead against the others. */
        const val GROWN = 18f / 13.5f
        val EDGE = listOf(Color.Black, Color.Transparent)
        /** Six stars, as shares of the width and the height. */
        val STARS = floatArrayOf(.12f, .3f, .27f, .16f, .44f, .27f, .55f, .1f, .86f, .36f, .9f, .12f)
    }
}
