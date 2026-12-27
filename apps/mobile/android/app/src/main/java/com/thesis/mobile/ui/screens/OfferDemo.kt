package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.platform.DarkFullWindow
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.LocalScreenChrome
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.ThesisMaterialTheme
import com.thesis.mobile.ui.theme.ThesisSpace

/**
 * Debug builds only (You, Developer): the buying screen with Microsoft's numbers, to look at while sales are off. It
 * talks to neither Google Play nor the server; its button only closes it.
 */
@Composable
internal fun OfferDemo(onClose: () -> Unit) {
    DarkFullWindow(onClose) {
        val bars = WindowInsets.safeDrawing.asPaddingValues()
        // The chrome belongs to the page under this window.
        CompositionLocalProvider(LocalScreenChrome provides null) {
            Box(Modifier.fillMaxSize()) {
                DeepDiveOfferScreen(
                    offer = DemoOffer,
                    onBuy = onClose,
                    onCheckAgain = onClose,
                    preview = DemoPreview,
                    padding = PaddingValues(
                        top = bars.calculateTopPadding() + ThesisSpace.topBar,
                        bottom = bars.calculateBottomPadding(),
                    ),
                )
                ThesisMaterialTheme(palette = InkDark) {
                    ThesisIconButton(
                        ThesisIcons.Back,
                        contentDescription = "Back",
                        onClick = onClose,
                        modifier = Modifier.padding(top = bars.calculateTopPadding(), start = ThesisSpace.xs),
                    )
                }
            }
        }
    }
}

private val DemoOffer = DeepDiveOffer("MSFT", OfferStep.ForSale, "€9.99")

/** Microsoft's year to June 2026, from its filings at the SEC. */
private val DemoPreview = OfferPreview("MSFT", "Microsoft", 1, 0, "USD", 331_839_000_000.0, 40, 91_154_000_000.0, 10,
    questions = listOf(DeepDiveQuestion.StrongestArgument, DeepDiveQuestion.WhichLight, DeepDiveQuestion.GoodsAndBills))
