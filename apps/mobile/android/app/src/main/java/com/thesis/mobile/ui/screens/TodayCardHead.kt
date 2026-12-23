package com.thesis.mobile.ui.screens

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CompanyCard
import kotlin.math.roundToInt
import kotlin.math.sqrt

/*
 * The head of a company card, all that shows of a closed one: its name, the line with its empty rule or the number that
 * stands on it, and the count in the middle of the seal.
 */

/** How a card's words fit its width at the reader's text size. Widths in px, from the card's left margin. */
@Immutable
internal class HeadFit(
    val name: TextStyle,
    val nameWidth: Int,
    val lineWidth: Int,
    /** The words under the line; the last two stay together. */
    val under: String,
    val count: TextStyle,
    /** The number on the rule, laid out in the largest size that fits; null while the rule is empty. */
    val number: TextLayoutResult?,
    /** The line runs under the count over the whole width, and the seal steps back behind it. */
    val wide: Boolean,
    /** The middle of the seal and of the count, from the card's right edge. */
    val centre: Dp,
    /** Words keep this far from the middle of the seal, all around it; 0 when nothing is in their way. */
    private val clear: Float,
) {
    /** The room for words that start [below] the middle of the seal: the circle gives way further down. */
    fun widthBelow(below: Float): Int =
        if (clear == 0f) lineWidth else lineWidth + (clear - sqrt((clear * clear - below * below).coerceIn(0f, clear * clear))).toInt()
}

@Composable
internal fun rememberHeadFit(card: CompanyCard, width: Dp): HeadFit {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    return remember(card.name, card.line, card.under, card.count, card.countCaption, card.seal.growth.isEmpty(), width, density) {
        fitHead(card, width, density, measurer)
    }
}

private fun fitHead(card: CompanyCard, width: Dp, density: Density, measurer: TextMeasurer): HeadFit = with(density) {
    val t = TodayCardTokens
    fun sized(style: TextStyle) = ThesisType.cappedFor(style, density)
    fun widthOf(text: String, style: TextStyle) = measurer.measure(text, style, softWrap = false, density = density).size.width
    fun longestWord(text: String, style: TextStyle) = text.split(' ').maxOf { widthOf(it, style) }

    val centre = if (width < t.narrowCard) t.sealXNarrow else t.sealX
    val full = (width - t.side * 2).roundToPx()
    val count = sized(if (!card.countIsWord) t.count else if (card.count.orEmpty().length <= 3) t.countWord else t.countLongWord)
    val countHalf = maxOf(card.count?.let { widthOf(it, count) } ?: 0, card.countCaption?.let { widthOf(it, t.line) } ?: 0) / 2
    val besideCount = if (countHalf == 0) full else (width - t.side - centre - t.countSide).roundToPx() - countHalf
    val besideSeal = if (card.seal.growth.isEmpty()) besideCount else minOf(besideCount, (width - t.side - centre - t.sealClear).roundToPx())
    val under = lastWordsTogether(card.under)
    val lineNeeds = card.line?.let { widthOf(it.label, t.line) + if (it.value == null) (t.ruleGap + t.ruleMin).roundToPx() else 0 } ?: 0
    val wide = maxOf(lineNeeds, longestWord(under, t.line)) > besideSeal

    val nameWidth = if (wide) besideCount else besideSeal
    val names = t.names.map(::sized)
    // A name is never cut inside a word; a long one takes a smaller size and two lines.
    val name = names.firstOrNull { widthOf(card.name, it) <= nameWidth }?.takeIf { it != names.last() }
        ?: names.drop(1).firstOrNull {
            longestWord(card.name, it) <= nameWidth &&
                measurer.measure(card.name, it, constraints = Constraints(maxWidth = nameWidth), density = density).lineCount <= 2
        }
        ?: names.last()
    val lineWidth = if (wide) full else besideSeal
    val number = card.line?.value?.let { value ->
        val sizes = t.numbers.map(::sized)
        measurer.measure(value, sizes.firstOrNull { widthOf(value, it) <= lineWidth } ?: sizes.last(), softWrap = false, density = density)
    }
    val clear = if (wide || card.seal.growth.isEmpty()) 0f else t.sealClear.toPx()
    HeadFit(name, nameWidth, lineWidth, under, count, number, wide, centre, clear)
}

/** No line break between the last two words, so that "14 January" or "than 8%" is never torn apart. */
internal fun lastWordsTogether(text: String): String =
    if (' ' in text) text.substringBeforeLast(' ') + '\u00A0' + text.substringAfterLast(' ') else text

private enum class HeadPart { Name, Label, Rule, Under, Count, Caption }

/**
 * [cut] is how much of the number is engraved (0 to 1) and [bead] how much of the gold bead is there before it starts;
 * both are read while drawing. [rule] goes on the rule.
 */
@Composable
internal fun CardHead(card: CompanyCard, fit: HeadFit, cut: () -> Float, bead: () -> Float, rule: Modifier, modifier: Modifier = Modifier) {
    val t = TodayCardTokens
    Layout(
        modifier = modifier,
        content = {
            Text(card.name, Modifier.layoutId(HeadPart.Name), style = fit.name, color = t.ink)
            card.line?.let { line ->
                Text(line.label, Modifier.layoutId(HeadPart.Label), style = t.line, color = t.ink)
                Rule(fit.number, cut, bead, rule.layoutId(HeadPart.Rule))
            }
            Text(fit.under, Modifier.layoutId(HeadPart.Under), style = t.line, color = t.ink)
            card.count?.let { Text(it, Modifier.layoutId(HeadPart.Count), style = fit.count, color = t.ink, softWrap = false) }
            card.countCaption?.let { Text(it, Modifier.layoutId(HeadPart.Caption), style = t.line, color = t.ink, softWrap = false) }
        },
    ) { measurables, constraints ->
        val parts = measurables.associateBy { it.layoutId as HeadPart }
        val width = constraints.maxWidth
        val side = t.side.roundToPx()
        val lines = Constraints(maxWidth = fit.lineWidth)
        val name = parts.getValue(HeadPart.Name).measure(Constraints(maxWidth = fit.nameWidth))
        val label = parts[HeadPart.Label]?.measure(lines)
        val count = parts[HeadPart.Count]?.measure(Constraints())
        val caption = parts[HeadPart.Caption]?.measure(Constraints())

        // The two lines of the count are centred by their ink, not by their line boxes: the eye sees the figures.
        val figures = if (count == null) 0f else fit.count.fontSize.toPx() * t.SERIF_CAP
        val letters = if (caption == null) 0f else t.line.fontSize.toPx() * t.SANS_CAP
        val between = if (count != null && caption != null) t.countGap.toPx() else 0f
        val ink = figures + between + letters
        val inkTop = (t.sealY.toPx() - ink / 2f).coerceAtLeast(t.headTop.toPx())
        val countY = count?.let { (inkTop + figures - it[FirstBaseline]).roundToInt() } ?: 0
        val captionY = caption?.let { (inkTop + ink - it[FirstBaseline]).roundToInt() } ?: 0
        val countFoot = if (count == null) 0 else maxOf(countY + count.height, captionY + (caption?.height ?: 0))

        val nameY = t.headTop.roundToPx()
        val nameFoot = nameY + name.height
        var y = if (fit.wide) maxOf(nameFoot, countFoot) else nameFoot
        val filled = fit.number != null
        val labelY = y + (if (filled || fit.wide) t.nameGapFilled else t.nameGap).roundToPx()
        var ruleX = side
        var ruleY = 0
        val ruled = label?.let {
            val left = it.width + t.ruleGap.roundToPx()
            y = labelY + it.height
            val rule = parts.getValue(HeadPart.Rule)
            when {
                filled -> {
                    ruleY = y
                    val across = maxOf(t.ruleFilled.roundToPx(), fit.number!!.size.width + t.ruleGap.roundToPx()).coerceAtMost(fit.lineWidth)
                    rule.measure(Constraints.fixedWidth(across)).also { p -> y += p.height + t.underGap.roundToPx() }
                }
                left + t.ruleMin.roundToPx() <= fit.lineWidth -> {
                    ruleX = side + left
                    ruleY = labelY + it[FirstBaseline] - t.ruleWidth.roundToPx() / 2
                    rule.measure(Constraints.fixedWidth(fit.lineWidth - left))
                }
                // Too little room beside the words: the rule gets a row of its own.
                else -> {
                    ruleY = y + t.ruleRow.roundToPx()
                    rule.measure(Constraints.fixedWidth(fit.lineWidth)).also { p -> y = ruleY + p.height + t.underGap.roundToPx() }
                }
            }
        }
        val underY = if (label == null) y + t.nameGapFilled.roundToPx() else y
        val under = parts.getValue(HeadPart.Under).measure(Constraints(maxWidth = fit.widthBelow((underY - t.sealY.toPx()).coerceAtLeast(0f))))
        val foot = maxOf(underY + under.height, countFoot) + t.headFoot.roundToPx()
        layout(width, maxOf((if (label == null) t.headMinPlain else t.headMin).roundToPx(), foot)) {
            val middle = width - fit.centre.roundToPx()
            name.place(side, nameY)
            label?.place(side, labelY)
            ruled?.place(ruleX, ruleY)
            under.place(side, underY)
            count?.let { it.place(middle - it.width / 2, countY) }
            caption?.let { it.place(middle - it.width / 2, captionY) }
        }
    }
}

/** An empty rule, or one with [number] standing on it. The bead runs along it and leaves the number behind. */
@Composable
private fun Rule(number: TextLayoutResult?, cut: () -> Float, bead: () -> Float, modifier: Modifier) {
    val t = TodayCardTokens
    val density = LocalDensity.current
    val height = with(density) { t.ruleWidth.roundToPx() + if (number == null) 0 else (number.firstBaseline + t.ruleDropFilled.toPx()).roundToInt() }
    Layout(
        modifier = modifier.drawWithCache {
            val stroke = t.ruleWidth.toPx()
            val gold = GoldBead(this)
            onDrawBehind {
                val foot = size.height - stroke / 2f
                drawLine(t.rule, Offset(0f, foot), Offset(size.width, foot), stroke)
                if (number == null) return@onDrawBehind
                val done = cut()
                if (done >= 1f) {
                    drawText(number, t.ink, shadow = Shadow.None)
                } else {
                    val x = size.width * t.EaseOut.transform(done)
                    val glow = t.hotGlow.toPx()
                    if (done > 0f) clipRect(-glow, -glow, x, size.height + glow) {
                        drawText(number, lerp(t.hot, t.ink, done), shadow = Shadow(t.hot, blurRadius = glow * (1f - done)))
                    }
                    gold.draw(this, Offset(x, foot), bead() * ((1f - done) * BEAD_FADE).coerceAtMost(1f))
                }
            }
        },
    ) { _, constraints -> layout(constraints.maxWidth, height) {} }
}

/** The bead leaves in the last fifth of its way. */
private const val BEAD_FADE = 5f

/** The bead of the landscape, here on a rule: a drop of gold with a glow around it. */
internal class GoldBead(density: Density) {
    private val radius = with(density) { TodayCardTokens.beadRadius.toPx() }
    private val halo = with(density) { TodayCardTokens.beadGlow.toPx() }
    private val glow = Brush.radialGradient(
        listOf(TodayCardTokens.bead.copy(alpha = 0.6f), TodayCardTokens.bead.copy(alpha = 0.2f), Color.Transparent), Offset.Zero, halo,
    )
    private val drop = Brush.radialGradient(
        0f to TodayCardTokens.beadLight, 0.45f to TodayCardTokens.bead, 1f to TodayCardTokens.beadDeep,
        center = Offset(-radius * 0.3f, -radius * 0.4f), radius = radius * 1.35f,
    )

    /** [share] 0 to 1: it grows and lights up. */
    fun draw(scope: DrawScope, at: Offset, share: Float) = with(scope) {
        if (share <= 0f) return@with
        translate(at.x, at.y) {
            drawRect(glow, Offset(-halo, -halo), Size(halo * 2f, halo * 2f), alpha = share)
            drawCircle(drop, radius * share, Offset.Zero, share)
        }
    }
}
