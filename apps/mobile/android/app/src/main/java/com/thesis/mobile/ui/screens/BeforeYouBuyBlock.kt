package com.thesis.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.copy.BeforeBuyCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.OfferTokens
import com.thesis.mobile.ui.theme.ThesisMaterialTheme
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * "Before you buy" near the top of the company page, while the person has no Deep Dive on it: how many of the four
 * warning lights are on (never which), one fact, and the questions the Deep Dive answers. Dark in both themes, as the
 * buying screen it leads to.
 */
@Composable
internal fun BeforeYouBuyBlock(view: BeforeYouBuyView, onSeeAnswers: () -> Unit, modifier: Modifier = Modifier) {
    ThesisMaterialTheme(palette = InkDark) {
        val p = LocalThesisPalette.current
        Column(
            modifier
                .fillMaxWidth()
                .clip(ThesisShape.card)
                .background(OfferTokens.scene)
                .padding(ThesisSpace.l),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
        ) {
            val year = view.periodEnd?.let(::parseDay)?.let { BeforeBuyCopy.yearTo(Fmt.dateWithYear(it)) }
            Text(
                listOfNotNull(BeforeBuyCopy.KICKER, year).joinToString(" · ").uppercase(),
                modifier = Modifier.fillMaxWidth(),
                style = ThesisType.eyebrow,
                color = p.accent,
                textAlign = TextAlign.Center,
            )
            WarningLights(view.failed, view.unknown)
            LightsHeadline(BeforeBuyCopy.headline(view), ThesisType.title, Modifier.fillMaxWidth().semantics { heading() })
            Text(
                listOfNotNull(BeforeBuyCopy.lede(view), BeforeBuyCopy.colours(view)).joinToString(" "),
                modifier = Modifier.fillMaxWidth(),
                style = ThesisType.body,
                color = p.ink2,
                textAlign = TextAlign.Center,
            )
            view.customerPercent?.let { Fact(view.company, it, view.customerPercentBefore) }
            if (view.questions.isNotEmpty()) {
                Questions(view.questions, view.company, view.failed)
                GoldButton(BeforeBuyCopy.SEE_ANSWERS, onSeeAnswers)
            }
        }
    }
}

@Composable
private fun Fact(company: String, percent: Int, before: Int?) {
    val p = LocalThesisPalette.current
    Column(
        Modifier.fillMaxWidth().clip(ThesisShape.card).background(OfferTokens.fact).padding(ThesisSpace.l),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.s),
    ) {
        Text(BeforeBuyCopy.FACT_KICKER.uppercase(), style = ThesisType.eyebrow, color = p.accent)
        Text(BeforeBuyCopy.customer(company, percent, before), style = ThesisType.lede, color = p.ink)
        Text(BeforeBuyCopy.FACT_SOURCE, style = ThesisType.bodySmall, color = p.ink2)
    }
}

/** The questions the Deep Dive answers, each with a small lock. The list itself does nothing: the button below it does. */
@Composable
internal fun Questions(questions: List<DeepDiveQuestion>, company: String, failed: Int, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    Column(modifier) {
        Text(
            BeforeBuyCopy.ANSWERED.uppercase(),
            Modifier.padding(bottom = ThesisSpace.s).semantics { heading() },
            style = ThesisType.eyebrow,
            color = p.accent,
        )
        questions.forEach { question ->
            ThesisDivider()
            Row(
                Modifier.fillMaxWidth().padding(vertical = ThesisSpace.m),
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(BeforeBuyCopy.question(question, company, failed), Modifier.weight(1f), style = ThesisType.lede, color = p.ink)
                Lock()
            }
        }
        ThesisDivider()
    }
}

@Composable
private fun Lock() {
    val color = LocalThesisPalette.current.accent
    Canvas(Modifier.size(ThesisSpace.l)) {
        val line = Stroke(size.width * 0.09f, cap = StrokeCap.Round)
        val body = Size(size.width * 0.7f, size.height * 0.48f)
        val left = (size.width - body.width) / 2f
        val top = size.height * 0.45f
        drawRoundRect(color, Offset(left, top), body, CornerRadius(size.width * 0.1f), line)
        val arch = Size(size.width * 0.42f, size.height * 0.5f)
        val archLeft = (size.width - arch.width) / 2f
        val archTop = size.height * 0.08f
        drawArc(color, 180f, 180f, false, Offset(archLeft, archTop), arch, style = line)
        for (x in listOf(archLeft, archLeft + arch.width)) {
            drawLine(color, Offset(x, archTop + arch.height / 2f), Offset(x, top), line.width)
        }
    }
}
