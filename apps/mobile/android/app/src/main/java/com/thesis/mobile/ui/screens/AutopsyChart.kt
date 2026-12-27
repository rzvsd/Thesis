package com.thesis.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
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
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.rememberTextMeasurer
import com.thesis.mobile.model.AutopsyPath
import com.thesis.mobile.ui.charts.kit.DrawOnKind
import com.thesis.mobile.ui.charts.kit.drawHaloText
import com.thesis.mobile.ui.charts.kit.rememberDrawOn
import com.thesis.mobile.ui.components.StatusSquare
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.AutopsyTokens
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.share
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val MonthYear = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH)

/** The price line cut at the purchase: faint before it, in colour after it. */
internal data class AutopsyLine(val before: List<Pair<LocalDate, Double>>, val after: List<Pair<LocalDate, Double>>) {
    val first: LocalDate get() = before.first().first
    val last: LocalDate get() = after.last().first
    val lowest: Double get() = (before + after).minOf { it.second }
    val highest: Double get() = (before + after).maxOf { it.second }
}

internal fun autopsyLine(path: AutopsyPath, boughtOn: LocalDate): AutopsyLine {
    // The price stands at the day of the purchase, also when it is of the nearest month.
    val buy = boughtOn to path.from.price
    val end = path.to.on to path.to.price
    return AutopsyLine(
        before = path.points.filter { it.on < boughtOn && it.on < path.from.on }.map { it.on to it.price } + buy,
        after = listOf(buy) + path.points.filter { it.on > boughtOn && it.on > path.from.on && it.on < path.to.on }.map { it.on to it.price } + end,
    )
}

/** The line in pieces: true where two prices are so far apart that the months between them are missing. */
internal fun pieces(points: List<Pair<LocalDate, Double>>): List<Pair<Boolean, List<Pair<LocalDate, Double>>>> {
    val out = mutableListOf<Pair<Boolean, MutableList<Pair<LocalDate, Double>>>>()
    points.zipWithNext { a, b ->
        val gap = b.first.toEpochDay() - a.first.toEpochDay() > MAX_DAYS_APART
        if (out.lastOrNull()?.first == gap) out.last().second += b else out += gap to mutableListOf(a, b)
    }
    return out
}

/** Prices are monthly; more than this between two of them and at least one month is missing. */
private const val MAX_DAYS_APART = 75

/** The share price from a year before the purchase to now, the purchase marked, and under it when warning signs came. */
@Composable
internal fun AutopsyChart(path: AutopsyPath, boughtOn: LocalDate, signs: List<LocalDate>, summary: String, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    val measurer = rememberTextMeasurer()
    val line = remember(path, boughtOn) { autopsyLine(path, boughtOn) }
    val drawOn = rememberDrawOn(DrawOnKind.Line, path to boughtOn)
    val color = if (path.change < 0) p.down else p.up
    val marks = signs.filter { it in boughtOn..line.last }
    val lane = with(LocalDensity.current) { ThesisType.tick.lineHeight.toDp() } + ThesisSpace.s
    val bought = measurer.measure(AutopsyCopy.boughtAt(sharePrice(path.from.price), path.from.typed), ThesisType.tape)
    val paid = measurer.measure(sharePrice(path.from.price), ThesisType.tape)
    val end = measurer.measure(sharePrice(path.to.price), ThesisType.statValue)
    val from = measurer.measure(line.first.format(MonthYear), ThesisType.tick)
    val to = measurer.measure(line.last.format(MonthYear), ThesisType.tick)

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(AutopsyTokens.chartHeight + lane + if (marks.isEmpty()) ThesisSpace.s else AutopsyTokens.signLane)
                .then(drawOn.modifier)
                .clearAndSetSemantics { contentDescription = summary },
        ) {
            val laneH = if (marks.isEmpty()) ThesisSpace.s.toPx() else AutopsyTokens.signLane.toPx()
            val top = bought.size.height + AutopsyTokens.labelGap.toPx() * 2
            val bottom = size.height - lane.toPx() - laneH
            val right = size.width - AutopsyTokens.endDot.toPx() - AutopsyTokens.dotRing.toPx()
            val days = (line.last.toEpochDay() - line.first.toEpochDay()).coerceAtLeast(1).toFloat()
            val spread = (line.highest - line.lowest).coerceAtLeast(line.highest * 0.02)
            fun x(on: LocalDate) = (on.toEpochDay() - line.first.toEpochDay()) / days * right
            fun y(price: Double) = bottom - ((price - line.lowest) / spread).toFloat() * (bottom - top)
            fun trace(points: List<Pair<LocalDate, Double>>) = Path().apply {
                points.forEachIndexed { i, (on, price) -> if (i == 0) moveTo(x(on), y(price)) else lineTo(x(on), y(price)) }
            }
            val buy = Offset(x(boughtOn), y(path.from.price))
            val last = Offset(x(line.last), y(path.to.price))
            val dashes = AutopsyTokens.dashes(AutopsyTokens.dash.toPx())
            val thin = ThesisSpace.border.toPx()

            drawLine(p.line2, Offset(0f, bottom + laneH), Offset(size.width, bottom + laneH), thin)
            fun priceLine(points: List<Pair<LocalDate, Double>>, ink: Color, width: Float) = pieces(points).forEach { (gap, part) ->
                // Months without a price are dashed: nobody knows the way in between.
                val stroke = if (gap) Stroke(thin, pathEffect = dashes) else Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)
                drawPath(trace(part), ink, style = stroke)
            }
            priceLine(line.before, p.ink2.share(AutopsyTokens.BEFORE_ALPHA), AutopsyTokens.chartLineBefore.toPx())
            drawLine(p.accent, Offset(buy.x, top - AutopsyTokens.labelGap.toPx()), Offset(buy.x, bottom + laneH), thin, pathEffect = dashes)
            drawLine(p.accent, buy, Offset(right, buy.y), thin, pathEffect = dashes)

            // The time after the purchase draws itself from left to right.
            clipRect(right = buy.x + (size.width - buy.x) * drawOn.value) {
                val after = trace(line.after)
                val area = Path().apply {
                    addPath(after)
                    lineTo(last.x, buy.y)
                    close()
                }
                drawPath(area, color.share(AutopsyTokens.AREA_ALPHA))
                priceLine(line.after, color, AutopsyTokens.chartLine.toPx())
                marks.forEach { on ->
                    val side = AutopsyTokens.signMark.toPx()
                    val corner = CornerRadius(ThesisSpace.xxs.toPx())
                    drawRoundRect(p.warn, Offset(x(on) - side / 2, bottom + (laneH - side) / 2), Size(side, side), corner)
                }
            }
            dot(buy, AutopsyTokens.purchaseDot.toPx(), p.accent, p.bg)
            // A long price in large letters: only the price then, and never a place left of the edge.
            val label = if (bought.size.width <= size.width) bought else paid
            val labelX = (buy.x - label.size.width / 2f).coerceIn(0f, (size.width - label.size.width).coerceAtLeast(0f))
            drawText(label, p.accent, Offset(labelX, 0f))
            if (drawOn.value >= 1f) {
                dot(last, AutopsyTokens.endDot.toPx(), color, p.bg)
                val gap = AutopsyTokens.labelGap.toPx() + AutopsyTokens.endDot.toPx()
                // Over or under all of the line that passes the label, so nothing runs through it.
                val left = size.width - end.size.width - gap
                val near = line.after.zipWithNext().filter { (_, b) -> x(b.first) >= left }.flatMap { (a, b) ->
                    val share = ((left - x(a.first)) / (x(b.first) - x(a.first)).coerceAtLeast(1f)).coerceIn(0f, 1f)
                    listOf(y(a.second) + (y(b.second) - y(a.second)) * share, y(b.second))
                } + last.y
                val over = near.min() - gap - end.size.height
                val under = near.max() + gap
                val words = label.size.height.toFloat()
                val isOver = path.change < 0 && over > buy.y || under + end.size.height > bottom + laneH
                // Never on the words of the purchase at the top.
                val labelY = if (isOver) over.coerceAtLeast(words) else under
                drawHaloText(end, Offset(size.width - end.size.width, labelY), p.ink, p.bg, AutopsyTokens.dotRing.toPx() * 2)
            }
            val tickY = size.height - from.size.height
            drawText(from, p.ink2, Offset(0f, tickY))
            if (from.size.width + to.size.width < size.width) drawText(to, p.ink2, Offset(size.width - to.size.width, tickY))
        }
        if (marks.isNotEmpty()) {
            Row(
                Modifier.clearAndSetSemantics { },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s),
            ) {
                StatusSquare(p.warn)
                Text(AutopsyCopy.SIGN_MARK, style = ThesisType.caption, color = p.ink2)
            }
        }
    }
}

private fun DrawScope.dot(at: Offset, radius: Float, color: Color, ring: Color) {
    drawCircle(ring, radius + AutopsyTokens.dotRing.toPx(), at)
    drawCircle(color, radius, at)
}

private fun DrawScope.drawText(layout: TextLayoutResult, color: Color, at: Offset) =
    drawHaloText(layout, at, color, Color.Transparent, 0f)

/** "$75.67"; a share under a dollar with four digits. */
internal fun sharePrice(value: Double): String = "\$" + Fmt.number(value, if (value < 1) 4 else 2)
