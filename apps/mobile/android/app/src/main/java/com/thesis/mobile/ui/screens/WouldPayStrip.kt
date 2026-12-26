package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.enterRise
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.shell.WouldPayAnswer
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import kotlinx.coroutines.delay

/** How long "Thank you" stays. */
private const val THANKS_MS = 3_000L

/** The one question about paying, in a strip under the page. After an answer it says thank you and goes by itself. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WouldPayStrip(thanked: Boolean, onAnswer: (WouldPayAnswer) -> Unit, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    val close by rememberUpdatedState(onClose)
    LaunchedEffect(thanked) {
        if (thanked) {
            delay(THANKS_MS)
            close()
        }
    }
    Column(modifier.fillMaxWidth().background(p.surface)) {
        ThesisDivider()
        Column(
            Modifier.padding(start = ThesisSpace.gutter, top = ThesisSpace.s, end = ThesisSpace.xs, bottom = ThesisSpace.s).enterRise(),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (thanked) DeepDiveOfferCopy.THANK_YOU else DeepDiveOfferCopy.WOULD_YOU_PAY,
                    modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                    style = ThesisType.body,
                    color = p.ink,
                )
                ThesisIconButton(ThesisIcons.Close, DeepDiveOfferCopy.CLOSE_QUESTION, onClose)
            }
            if (!thanked) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    WouldPayAnswer.entries.forEach { SecondaryButton(DeepDiveOfferCopy.wouldPay(it), { onAnswer(it) }) }
                }
            }
        }
    }
}
