package com.thesis.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.ChangeTone
import com.thesis.mobile.model.CompanyChange
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.WhatChangedCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.OfferTokens
import com.thesis.mobile.ui.theme.ThesisMaterialTheme
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * "What changed" near the top of the company page, when a report came out after the person's last Deep Dive on it: what
 * changed, both periods, and the way to the update. Which warning is new, and the numbers, come with that Deep Dive. Dark
 * in both themes, as "Before you buy", whose place it takes.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WhatChangedBlock(
    view: WhatChangedView,
    onUpdate: () -> Unit,
    onOpen: (reportId: String) -> Unit,
    onCompare: (older: String, newer: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    ThesisMaterialTheme(palette = InkDark) {
        val p = LocalThesisPalette.current
        val changes = view.changes
        Column(
            modifier
                .fillMaxWidth()
                .clip(ThesisShape.card)
                .background(OfferTokens.scene)
                .padding(ThesisSpace.l),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
        ) {
            Text(Words.WHAT_CHANGED.uppercase(), style = ThesisType.eyebrow, color = p.accent)
            Text(
                if (view.isTheirs) WhatChangedCopy.between(view) else WhatChangedCopy.headline(changes?.size),
                Modifier.semantics { heading() },
                style = ThesisType.capped(ThesisType.title),
                color = p.ink,
            )
            when {
                changes == null -> Unit
                changes.isEmpty() -> Text(WhatChangedCopy.NOTHING_HOW, style = ThesisType.body, color = p.ink2)
                else -> Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) { changes.forEach { Change(it) } }
            }
            Column(Modifier.clip(ThesisShape.card).background(OfferTokens.fact).padding(horizontal = ThesisSpace.l)) {
                Research(WhatChangedCopy.BEFORE, view.before, shown(view.beforeGotAt)?.let { WhatChangedCopy.got(it, view.beforePaid) })
                ThesisDivider()
                Research(WhatChangedCopy.AFTER, view.after, shown(view.afterFiled)?.let(WhatChangedCopy::published))
            }
            val theirs = view.afterReportId
            when {
                theirs != null -> FlowRow(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.l)) {
                    TextAction(WhatChangedCopy.open(view.after), { onOpen(theirs) })
                    if (view.isLikeForLike) TextAction(WhatChangedCopy.COMPARE, { onCompare(view.beforeReportId, theirs) })
                }
                view.isAvailable -> GoldButton(WhatChangedCopy.update(view.price), onUpdate)
            }
        }
    }
}

private fun shown(day: String?): String? = day?.let(::parseDay)?.let { Fmt.dateWithYear(it) }

@Composable
private fun Change(change: CompanyChange) {
    val p = LocalThesisPalette.current
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
    ) {
        Sign(change.tone, Modifier.padding(top = ThesisSpace.xs))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
            Text(change.text, style = ThesisType.lede, color = p.ink)
            change.detail?.let { Text(it, style = ThesisType.bodySmall, color = p.ink2) }
        }
    }
}

/** Green arrow up, amber arrow down, red "!": the shape says it too, not only the colour. */
@Composable
private fun Sign(tone: ChangeTone, modifier: Modifier) {
    val p = LocalThesisPalette.current
    val colour = when (tone) {
        ChangeTone.Better -> p.pos
        ChangeTone.Worse -> p.warn
        ChangeTone.Warning -> p.neg
    }
    val says = WhatChangedCopy.tone(tone)
    Canvas(modifier.size(ThesisSpace.l).semantics { contentDescription = says }) {
        drawCircle(colour)
        val s = size.width
        val line = s * 0.12f
        if (tone == ChangeTone.Warning) {
            drawLine(OfferTokens.scene, Offset(s / 2, s * 0.24f), Offset(s / 2, s * 0.56f), line, StrokeCap.Round)
            drawCircle(OfferTokens.scene, line * 0.62f, Offset(s / 2, s * 0.75f))
        } else {
            val up = tone == ChangeTone.Better
            val tip = if (up) s * 0.28f else s * 0.72f
            val foot = if (up) s * 0.66f else s * 0.34f
            drawPath(
                Path().apply {
                    moveTo(s / 2, tip)
                    lineTo(s * 0.74f, foot)
                    lineTo(s * 0.26f, foot)
                    close()
                },
                OfferTokens.scene,
            )
        }
    }
}

/** One of the two periods, and when it came. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Research(title: String, period: String, day: String?) {
    val p = LocalThesisPalette.current
    Column(
        Modifier.fillMaxWidth().padding(vertical = ThesisSpace.m).semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs),
    ) {
        Text(title, style = ThesisType.bodySmall, color = p.ink2)
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(PeriodCopy.name(period), Modifier.padding(end = ThesisSpace.m), style = ThesisType.subhead, color = p.ink)
            if (day != null) Text(day, Modifier.align(Alignment.CenterVertically), style = ThesisType.bodySmall, color = p.ink2)
        }
    }
}
