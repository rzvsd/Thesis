package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.AutopsyMoment
import com.thesis.mobile.model.AutopsyMoved
import com.thesis.mobile.model.AutopsyNumber
import com.thesis.mobile.model.AutopsyPath
import com.thesis.mobile.model.AutopsySign
import com.thesis.mobile.model.AutopsyUnit
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.StatusBadge
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisLink
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.AutopsyTokens
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.markColor
import com.thesis.mobile.ui.theme.textColor
import com.thesis.mobile.ui.theme.tnum
import java.time.LocalDate
import kotlin.math.abs

/** One bar of the price in parts: it reaches from [from] to [to] dollars. */
internal data class PricePart(val label: String, val text: String, val from: Double, val to: Double, val tone: Tone)

/** What was paid, what the business and the price tag did to it, and what is left. The parts add up. */
internal fun priceParts(path: AutopsyPath, moved: AutopsyMoved): List<PricePart> {
    val (paid, now) = path.from.price to path.to.price
    fun step(label: String, from: Double, to: Double) = PricePart(
        label = label,
        text = (if (to < from) Fmt.MINUS else "+") + sharePrice(abs(to - from)),
        from = from,
        to = to,
        tone = if (to < from) Tone.Unfavourable else Tone.Favourable,
    )
    return listOf(
        PricePart(AutopsyCopy.paidBar(path.from.typed), sharePrice(paid), 0.0, paid, Tone.Neutral),
        step(AutopsyCopy.businessBar(moved.bySales), paid, moved.businessPrice),
        step(AutopsyCopy.TAG_BAR, moved.businessPrice, now),
        PricePart(AutopsyCopy.NOW_BAR, sharePrice(now), 0.0, now, Tone.Neutral),
    )
}

@Composable
internal fun PricePartsCard(path: AutopsyPath, moved: AutopsyMoved) {
    val p = LocalThesisPalette.current
    val parts = priceParts(path, moved)
    val most = parts.maxOf { maxOf(it.from, it.to) }
    ThesisCard {
        parts.forEach { part ->
            Column(
                Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
                verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                    Text(part.label, Modifier.weight(1f).alignByBaseline(), style = ThesisType.body, color = p.ink)
                    Text(
                        part.text,
                        Modifier.alignByBaseline(),
                        style = ThesisType.rowTitle.tnum(),
                        color = if (part.tone == Tone.Neutral) p.ink else part.tone.textColor(p),
                    )
                }
                PartBar(part, most, if (part.tone == Tone.Neutral) p.accent else part.tone.markColor(p))
            }
        }
        ThesisDivider()
        Text(AutopsyCopy.tagMeaning(moved.bySales), style = ThesisType.bodySmall, color = p.ink2)
    }
}

@Composable
private fun PartBar(part: PricePart, most: Double, color: Color) {
    val p = LocalThesisPalette.current
    Box(
        Modifier.fillMaxWidth().height(AutopsyTokens.partBar).drawBehind {
            val radius = CornerRadius(AutopsyTokens.partRadius.toPx())
            fun x(value: Double) = (value / most).toFloat() * size.width
            val left = x(minOf(part.from, part.to))
            // A small part stays visible.
            val width = (x(maxOf(part.from, part.to)) - left).coerceAtLeast(ThesisSpace.xxs.toPx())
            drawRoundRect(p.surface2, cornerRadius = radius)
            drawRoundRect(color, Offset(left.coerceAtMost(size.width - width), 0f), Size(width, size.height), radius)
        },
    )
}

internal fun numberText(line: AutopsyNumber, value: Double?, currency: String): String = when {
    value == null -> Words.NOT_REPORTED
    line.unit == AutopsyUnit.Money -> Fmt.money(value, currency)
    line.unit == AutopsyUnit.Percent -> Fmt.pct(value, 1)
    else -> (if (value < 0) Fmt.MINUS else "") + Fmt.currencyPrefix(currency) + Fmt.number(abs(value), 2)
}

/** Each number on the day of the purchase and now, with how it moved. */
@Composable
internal fun ThenNowCard(numbers: List<AutopsyNumber>, currency: String) {
    val p = LocalThesisPalette.current
    RowGroup {
        numbers.forEach { line ->
            row {
                Column(
                    Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
                        .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.rowPaddingV),
                    verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxs),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                        Text(line.label, Modifier.weight(1f).alignByBaseline(), style = ThesisType.body, color = p.ink)
                        val tone = when (line.good) {
                            true -> Tone.Favourable
                            false -> Tone.Unfavourable
                            null -> Tone.Neutral
                        }
                        // From a loss there is no percent, so a word says which way it went.
                        val moved = when {
                            line.change.isNotEmpty() -> AutopsyCopy.change(line.change)
                            line.good == true -> AutopsyCopy.BETTER
                            line.good == false -> AutopsyCopy.WORSE
                            else -> ""
                        }
                        if (moved.isNotEmpty()) {
                            Text(
                                moved, Modifier.alignByBaseline(),
                                style = ThesisType.rowTitle.tnum(), color = tone.textColor(p),
                            )
                        }
                    }
                    Text(
                        "${AutopsyCopy.THEN} ${numberText(line, line.then, currency)} · " +
                            "${AutopsyCopy.NOW_WORD.lowercase()} ${numberText(line, line.now, currency)}",
                        style = ThesisType.bodySmall.tnum(),
                        color = p.ink2,
                    )
                }
            }
        }
    }
}

/** The six warning signs in the order that is fair to the person: on at the purchase, came later, not on, not known. */
@Composable
internal fun SignsCard(signs: List<AutopsySign>) {
    val groups = listOf(
        Triple(AutopsyCopy.WERE_ON, Tone.Attention, signs.filter { it.then.on == true }),
        Triple(AutopsyCopy.CAME, Tone.Unfavourable, signs.filter { it.then.on != true && it.cameOn != null }),
        Triple(AutopsyCopy.STAYED_OFF, Tone.Favourable, signs.filter { it.then.on == false && it.cameOn == null }),
        Triple(Words.NOT_REPORTED, Tone.Unknown, signs.filter { it.then.on == null && it.cameOn == null }),
    ).filter { it.third.isNotEmpty() }
    ThesisCard {
        groups.forEachIndexed { i, (label, tone, list) ->
            if (i > 0) ThesisDivider()
            StatusBadge(label, tone, Modifier.semantics { heading() })
            list.forEach { SignRow(it, tone) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SignRow(sign: AutopsySign, tone: Tone) {
    val p = LocalThesisPalette.current
    val wasOn = tone == Tone.Attention || tone == Tone.Unfavourable
    Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxs)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            Text(sign.title, style = if (wasOn) ThesisType.rowTitle else ThesisType.body, color = if (wasOn) p.ink else p.ink2)
        }
        if (sign.then.text.isNotEmpty()) SignLine(AutopsyCopy.THEN, sign.then.text)
        if (wasOn) {
            sign.cameOn?.let { Text(AutopsyCopy.cameWith(Fmt.dateWithYear(it)), style = ThesisType.bodySmall, color = p.ink2) }
            if (sign.now.text.isNotEmpty()) {
                val state = if (sign.now.on == true) AutopsyCopy.STILL_ON else AutopsyCopy.OFF_AGAIN
                SignLine(AutopsyCopy.NOW_WORD, "${sign.now.text}. $state.")
            }
        }
    }
}

@Composable
private fun SignLine(time: String, text: String) {
    Text("$time: $text", style = ThesisType.bodySmall, color = LocalThesisPalette.current.ink2)
}

/** What came after the purchase, one mark for each day, down a line that starts at the purchase. */
@Composable
internal fun AfterCard(moments: List<AutopsyMoment>, onOpenUrl: (String) -> Unit) {
    val p = LocalThesisPalette.current
    ThesisCard {
        Column {
            moments.forEachIndexed { i, moment ->
                val mark = when (moment) {
                    is AutopsyMoment.Bought -> p.accent
                    is AutopsyMoment.SignCame -> Tone.Attention.markColor(p)
                    is AutopsyMoment.News -> p.control
                }
                TimelineRow(mark, isFirst = i == 0, isLast = i == moments.lastIndex) {
                    Text(Fmt.dateWithYear(moment.on), style = ThesisType.caption.tnum(), color = p.muted)
                    when (moment) {
                        is AutopsyMoment.Bought -> Text(AutopsyCopy.BOUGHT, style = ThesisType.rowTitle, color = p.ink)
                        is AutopsyMoment.SignCame -> moment.signs.forEach {
                            Text(AutopsyCopy.signCame(it.title), style = ThesisType.body, color = p.ink)
                        }
                        is AutopsyMoment.News -> {
                            Text(moment.event.title, style = ThesisType.body, color = p.ink)
                            if (moment.event.times > 1) {
                                Text(AutopsyCopy.times(moment.event.times), style = ThesisType.bodySmall, color = p.ink2)
                            }
                            moment.event.url?.let { url -> ThesisLink(AutopsyCopy.READ, { onOpenUrl(url) }) }
                        }
                    }
                }
            }
        }
        if (moments.size == 1) Text(AutopsyCopy.NOTHING_CAME, style = ThesisType.bodySmall, color = p.ink2)
    }
}

@Composable
private fun TimelineRow(mark: Color, isFirst: Boolean, isLast: Boolean, content: @Composable () -> Unit) {
    val p = LocalThesisPalette.current
    Column(
        Modifier
            .fillMaxWidth()
            .drawBehind {
                val at = Offset(AutopsyTokens.railMark.toPx() / 2, AutopsyTokens.railMarkTop.toPx())
                val from = if (isFirst) at.y else 0f
                val to = if (isLast) at.y else size.height
                drawLine(p.line2, Offset(at.x, from), Offset(at.x, to), ThesisSpace.borderStrong.toPx())
                drawCircle(p.surface, AutopsyTokens.railMark.toPx() / 2 + ThesisSpace.xxs.toPx(), at)
                drawCircle(mark, AutopsyTokens.railMark.toPx() / 2, at)
            }
            .padding(start = AutopsyTokens.railWidth, bottom = if (isLast) ThesisSpace.xxs else ThesisSpace.l)
            .semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxs),
    ) { content() }
}

/** The days on which a warning sign came, for the marks under the price line. */
internal fun signDays(signs: List<AutopsySign>): List<LocalDate> = signs.mapNotNull { it.cameOn }.distinct().sorted()
