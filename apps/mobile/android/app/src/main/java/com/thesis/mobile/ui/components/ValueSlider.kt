package com.thesis.mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.LayoutDirection
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.rememberHaptics
import com.thesis.mobile.ui.theme.Kit
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.tnum
import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.roundToInt

/** The steps of a slider: every value it can take is [min] plus a whole number of [step]s, up to [max]. */
data class SliderRange(val min: Double, val max: Double, val step: Double) {
    init {
        require(max > min && step > 0) { "A slider needs a range and a step" }
    }

    val count: Int get() = ((max - min) / step).roundToInt()

    /** The nearest value the slider can take, free of the dust of adding 0.1 many times. */
    fun snap(value: Double): Double {
        val steps = ((value.coerceIn(min, max) - min) / step).roundToInt().coerceIn(0, count)
        return BigDecimal.valueOf(min).add(BigDecimal.valueOf(step).multiply(BigDecimal.valueOf(steps.toLong())))
            .setScale(DIGITS, RoundingMode.HALF_UP).toDouble().coerceAtMost(max)
    }

    fun fraction(value: Double): Float = ((value.coerceIn(min, max) - min) / (max - min)).toFloat()

    private companion object {
        const val DIGITS = 6
    }
}

/**
 * A number to play with: [label] and its [valueText] on one line, then a slider between a "less" and a "more" button
 * (a drag is quick, a button is exact), then an optional [helper]. [usual] marks the value it started from with a
 * tick on the track. TalkBack hears the label and [valueText] and changes it by one step.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ValueSlider(
    label: String,
    value: Double,
    valueText: String,
    range: SliderRange,
    onValueChange: (Double) -> Unit,
    modifier: Modifier = Modifier,
    helper: String? = null,
    usual: Double? = null,
    enabled: Boolean = true,
) {
    val p = LocalThesisPalette.current
    val haptics = rememberHaptics()
    val current by rememberUpdatedState(value)
    val change = { next: Double ->
        val snapped = range.snap(next)
        if (snapped != current) {
            haptics.tick()
            onValueChange(snapped)
        }
    }
    val ink = if (enabled) p.ink else p.line2
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(label, Modifier.weight(1f), style = ThesisType.rowTitle, color = if (enabled) p.ink else p.muted)
            // The slider under it says the value to TalkBack.
            Text(valueText, style = ThesisType.statValue.tnum(), color = if (enabled) p.ink else p.muted)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            ThesisIconButton(
                ThesisIcons.Less,
                contentDescription = KitCopy.less(label),
                onClick = { change(value - range.step) },
                enabled = enabled && value > range.min,
            )
            Slider(
                value = value.toFloat(),
                onValueChange = { change(it.toDouble()) },
                modifier = Modifier.weight(1f).semantics {
                    contentDescription = label
                    stateDescription = valueText
                },
                enabled = enabled,
                valueRange = range.min.toFloat()..range.max.toFloat(),
                steps = (range.count - 1).coerceAtLeast(0),
                interactionSource = remember { MutableInteractionSource() },
                thumb = {
                    Box(
                        Modifier
                            .size(Kit.sliderThumb)
                            .background(ink, CircleShape)
                            .border(ThesisSpace.borderFocus, p.surface, CircleShape),
                    )
                },
                track = {
                    Box(
                        Modifier.fillMaxWidth().height(Kit.sliderThumb).drawBehind {
                            val track = Kit.meterTrack.toPx()
                            val top = (size.height - track) / 2f
                            val radius = CornerRadius(track / 2f)
                            val rtl = layoutDirection == LayoutDirection.Rtl
                            fun x(fraction: Float) = if (rtl) size.width * (1f - fraction) else size.width * fraction
                            drawRoundRect(p.line2, Offset(0f, top), Size(size.width, track), radius)
                            // From the usual value when there is one, so the bar shows the change; else from the start.
                            val from = x(usual?.let(range::fraction) ?: 0f)
                            val to = x(range.fraction(value))
                            drawRoundRect(ink, Offset(minOf(from, to), top), Size(kotlin.math.abs(to - from), track), radius)
                            if (usual != null) {
                                val mark = ThesisSpace.borderFocus.toPx()
                                drawRect(p.control, Offset(from - mark / 2f, 0f), Size(mark, size.height))
                            }
                        },
                    )
                },
            )
            ThesisIconButton(
                ThesisIcons.Add,
                contentDescription = KitCopy.more(label),
                onClick = { change(value + range.step) },
                enabled = enabled && value < range.max,
            )
        }
        if (helper != null) Text(helper, style = ThesisType.caption, color = p.ink2)
    }
}
