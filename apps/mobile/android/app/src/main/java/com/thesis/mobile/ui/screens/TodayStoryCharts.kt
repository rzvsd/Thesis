package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.draw.CacheDrawScope
import androidx.compose.ui.draw.DrawResult
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayStoryColors
import com.thesis.mobile.ui.theme.TodayStoryType
import com.thesis.mobile.ui.today.OrbitBody
import com.thesis.mobile.ui.today.WeekColumn
import com.thesis.mobile.ui.today.placeOrbit
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/* The story's two drawings that say something: how near the next results are, and what fills the busiest week. */

/** The words inside the drawings. They grow with the user's font size as far as a drawing has room for them. */
@Immutable
internal data class ArtWords(val mark: TextStyle, val name: TextStyle, val weekday: TextStyle, val day: TextStyle)

@Composable
internal fun rememberArtWords() = ArtWords(
    ThesisType.capped(TodayStoryType.mark), ThesisType.capped(TodayStoryType.name),
    ThesisType.capped(TodayStoryType.weekday), ThesisType.capped(TodayStoryType.day),
)

// ---- The orbit

private const val STRANDS = 3
private const val RING_POINTS = 240
private const val WIDEST = 156f
private const val NAME_WIDE = 128f

private class Body(
    val x: Float, val y: Float, val radius: Float, val angle: Float,
    val strands: List<FloatArray>, val mark: TextLayoutResult, val name: TextLayoutResult, val nameBox: Rect, val body: OrbitBody,
)

internal fun CacheDrawScope.orbit(bodies: List<OrbitBody>, measurer: TextMeasurer, words: ArtWords, r: Rect, drawn: () -> Float): DrawResult {
    val u = density
    val line = TodayStoryColors.line
    val marks = bodies.map { measurer.measure(it.mark, words.mark) }
    val names = bodies.map {
        measurer.measure(
            it.name, words.name.copy(textAlign = TextAlign.Center), TextOverflow.Ellipsis, maxLines = 2,
            constraints = Constraints(maxWidth = min(NAME_WIDE * u, r.width * 0.36f).roundToInt()),
        )
    }
    val today = measurer.measure(TodayPageCopy.TODAY, words.name)
    val disc = max(18f * u, marks.maxOf { max(it.size.width, it.size.height) } / 2f + 5f * u)
    val gap = 5f * u
    val dot = 6.5f * u
    val sideways = 12f * u
    val area = Size(r.width - 2 * sideways, r.height)
    // The dot is the middle of the rings; its word hangs under it, so the room around the dot is twice as high as that.
    val middle = Size(today.size.width + 2 * gap, 2 * (dot + gap + today.size.height))
    val places = placeOrbit(area, disc, names.map { Size(it.size.width.toFloat(), it.size.height.toFloat()) }, middle, gap, WIDEST * u)
    val origin = Offset(r.left + sideways, r.top)
    val centre = r.center
    val all = places.mapIndexed { i, p ->
        val at = origin + p.disc
        Body(at.x, at.y, p.radius, p.angle, strands(centre, p.radius, p.angle, bodies[i].petals, 2.6f * u), marks[i], names[i], p.name.translate(origin), bodies[i])
    }
    val path = Path()
    val hair = Stroke(0.9f * u)
    val rim = Stroke(1.6f * u)
    val dashes = Stroke(1.6f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.4f * u, 3.4f * u)))
    return onDrawBehind {
        val t = drawn()
        val e = artEase(t)
        all.forEachIndexed { i, b ->
            val points = (RING_POINTS * artEase(t * 1.8f - i * 0.18f)).toInt()
            if (points > 0) b.strands.forEach { xy ->
                path.rewind()
                path.moveTo(xy[0], xy[1])
                for (q in 1..points) path.lineTo(xy[2 * q], xy[2 * q + 1])
                drawPath(path, line, 0.55f, hair)
            }
        }
        drawCircle(line, dot, centre)
        erase(Rect(centre.x - today.size.width / 2f, centre.y + dot + gap, centre.x + today.size.width / 2f, centre.y + dot + gap + today.size.height), 1f)
        drawText(today, line, Offset(centre.x - today.size.width / 2f, centre.y + dot + gap))
        all.forEachIndexed { i, b ->
            val shown = artPart(t * 3f - i * 0.3f)
            if (shown <= 0f) return@forEachIndexed
            // The names come once their discs have nearly arrived.
            val named = artPart(t * 3.4f - 1.7f - i * 0.2f)
            if (named > 0f) {
                erase(b.nameBox, named)
                drawText(b.name, line, b.nameBox.topLeft, alpha = named)
            }
            val angle = b.angle - (1f - e) * 1.6f
            val at = Offset(centre.x + b.radius * cos(angle), centre.y + b.radius * sin(angle))
            // The ring stops short of the disc, as a line does at a name on an old map.
            drawCircle(line, disc + 3f * u, at, alpha = shown, blendMode = BlendMode.DstOut)
            drawCircle(TodayStoryColors.card(b.body.hue).foot, disc, at, alpha = shown)
            drawCircle(line, disc, at, alpha = shown, style = if (b.body.confirmed) rim else dashes)
            drawText(b.mark, line, at - Offset(b.mark.size.width / 2f, b.mark.size.height / 2f), alpha = shown)
        }
    }
}

/** Three waving lines around one ring, each as x, y, x, y, starting at [from] and running back. */
private fun strands(c: Offset, radius: Float, from: Float, petals: Int, wave: Float): List<FloatArray> = List(STRANDS) { k ->
    FloatArray(2 * (RING_POINTS + 1)).also { xy ->
        for (q in 0..RING_POINTS) {
            val a = from - 2f * PI.toFloat() * q / RING_POINTS
            val w = radius + wave * sin(a * petals + (k - 1) * 2.1f)
            xy[2 * q] = c.x + w * cos(a)
            xy[2 * q + 1] = c.y + w * sin(a)
        }
    }
}

/** Takes the engraving away under a word, so no line runs through it. */
private fun DrawScope.erase(box: Rect, alpha: Float) {
    val side = 3f * density
    drawRoundRect(
        TodayStoryColors.line, Offset(box.left - side, box.top), Size(box.width + 2 * side, box.height), CornerRadius(side), alpha = alpha,
        blendMode = BlendMode.DstOut,
    )
}

// ---- The columns

private const val WEEK_WIDE = 560f
private const val WEEK_HIGH = 270f

internal fun CacheDrawScope.week(columns: List<WeekColumn>, measurer: TextMeasurer, words: ArtWords, r: Rect, drawn: () -> Float): DrawResult {
    val u = density
    val line = TodayStoryColors.line
    val wide = min(r.width - 2 * 24f * u, WEEK_WIDE * u)
    val slot = wide / columns.size
    val left = r.center.x - wide / 2
    val inset = 4f * u
    val names = fitting(columns.flatMap { it.names }, words.name, slot - 2f * u, measurer)
    val labels = columns.map { c ->
        c.names.map {
            measurer.measure(it, names.copy(textAlign = TextAlign.Center), TextOverflow.Ellipsis, maxLines = 2, constraints = Constraints(maxWidth = slot.roundToInt()))
        }
    }
    val weekdays = columns.map { measurer.measure(it.weekday, fitting(columns.map { c -> c.weekday }, words.weekday, slot, measurer)) }
    val days = columns.map { measurer.measure(it.day, words.day) }
    val under = 8f * u + weekdays.maxOf { it.size.height } + days.maxOf { it.size.height }
    val lift = 10f * u
    // Every column with its names has to fit; the busiest one is not always the one with most names.
    val room = r.height - under
    val high = columns.indices.minOf { i ->
        val above = labels[i].sumOf { it.size.height } + if (labels[i].isEmpty()) 0f else lift
        if (columns[i].share > 0f) (room - above) / columns[i].share else Float.MAX_VALUE
    }.coerceIn(0f, WEEK_HIGH * u)
    val top = columns.indices.maxOf { i -> high * columns[i].share + labels[i].sumOf { it.size.height } }
    val base = r.center.y + (top + lift - under) / 2f
    val step = 5f * u
    return onDrawBehind {
        val t = drawn()
        columns.forEachIndexed { i, c ->
            val full = c.share > 0f
            val h = (high * c.share + step) * artEase(t * 1.9f - i * 0.16f)
            val x = left + i * slot
            val ink = if (full) 1f else 0.4f
            var y = 0f
            while (y < h) {
                // Finer towards the top, so a column has a foot.
                drawLine(line, Offset(x + inset, base - y), Offset(x + slot - inset, base - y), artMix(1.7f, 1f, y / (high + step)) * u, alpha = ink)
                y += step
            }
            drawLine(line, Offset(x + inset, base - h), Offset(x + slot - inset, base - h), 2.4f * u, StrokeCap.Butt, alpha = ink)
            val named = artPart(t * 3f - 1.6f)
            var foot = base - h - lift
            labels[i].asReversed().forEach { name ->
                foot -= name.size.height
                drawText(name, line, Offset(x + (slot - name.size.width) / 2f, foot), alpha = named)
            }
            val quiet = if (full) 1f else 0.8f
            drawText(weekdays[i], line, Offset(x + (slot - weekdays[i].size.width) / 2f, base + 8f * u), alpha = quiet)
            drawText(days[i], line, Offset(x + (slot - days[i].size.width) / 2f, base + 8f * u + weekdays[i].size.height), alpha = quiet)
        }
    }
}

private const val SMALLEST = 0.7f

/** [style], smaller when the longest word of [texts] would not fit in [width]: a word is never broken in two. */
private fun fitting(texts: List<String>, style: TextStyle, width: Float, measurer: TextMeasurer): TextStyle {
    val longest = texts.maxOfOrNull { measurer.measure(it, style).multiParagraph.minIntrinsicWidth } ?: return style
    return TodayStoryType.scaled(style, (width / longest).coerceIn(SMALLEST, 1f))
}
