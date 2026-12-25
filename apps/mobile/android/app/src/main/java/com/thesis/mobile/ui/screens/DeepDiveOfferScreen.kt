package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.HeroBand
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.copy.ReportCopy
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.HeroUnderBars
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.exceptTop
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * The offer to buy one company's Deep Dive, in the place of the generation screen when the server asks for a payment
 * (docs/rebuild/DECISIONS.md D9; never while sales are off). The same hero and chapter list as the build that follows
 * it, one button with Google's own price, and what the payment covers. While a payment waits or could not be
 * confirmed, the button only checks again: nobody is asked to pay twice.
 */
@Composable
fun DeepDiveOfferScreen(
    offer: DeepDiveOffer,
    onBuy: () -> Unit,
    onCheckAgain: () -> Unit,
    modifier: Modifier = Modifier,
    padding: PaddingValues? = null,
) {
    val p = LocalThesisPalette.current
    if (padding != null) HeroUnderBars()
    Column(
        modifier
            .fillMaxSize()
            .background(p.bg)
            .then(if (padding != null) Modifier.padding(padding.exceptTop()) else Modifier)
            .verticalScroll(rememberScrollState()),
    ) {
        OfferHero(offer, padding)
        Column(
            Modifier
                .fillMaxWidth()
                .widthIn(max = ThesisSpace.contentMaxWidth)
                .align(Alignment.CenterHorizontally)
                .padding(horizontal = ThesisSpace.gutter, vertical = ThesisSpace.xxl),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
        ) {
            offer.notice?.let { InlineBanner(DeepDiveOfferCopy.notice(it), tone = BannerTone.Attention) }
            OfferButton(offer, onBuy, onCheckAgain)
            ThesisCard(title = DeepDiveOfferCopy.TERMS_TITLE) {
                DeepDiveOfferCopy.terms(offer.ticker).forEachIndexed { index, line ->
                    if (index > 0) ThesisDivider()
                    Text(line, style = ThesisType.body, color = p.ink2)
                }
            }
        }
        ChapterList(
            Modifier
                .fillMaxWidth()
                .widthIn(max = ThesisSpace.contentMaxWidth)
                .align(Alignment.CenterHorizontally)
                .padding(start = ThesisSpace.gutter, end = ThesisSpace.gutter, top = ThesisSpace.s, bottom = ThesisSpace.x5),
        )
    }
}

@Composable
private fun OfferHero(offer: DeepDiveOffer, padding: PaddingValues?) {
    HeroBand(
        contentPadding = PaddingValues(
            start = ThesisSpace.gutter,
            end = ThesisSpace.gutter,
            top = (padding?.calculateTopPadding() ?: ThesisSpace.headerTop) + ThesisSpace.l,
            bottom = ThesisSpace.x3,
        ),
    ) {
        val hero = LocalThesisPalette.current
        Column(
            Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.m),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                ReportCopy.buildingEyebrow(offer.ticker).uppercase(),
                style = ThesisType.eyebrow,
                color = hero.accent,
                textAlign = TextAlign.Center,
            )
            Text(
                DeepDiveOfferCopy.title(offer.step),
                modifier = Modifier.semantics {
                    heading()
                    liveRegion = LiveRegionMode.Polite
                },
                style = ThesisType.title,
                color = hero.ink,
                textAlign = TextAlign.Center,
            )
            Text(
                DeepDiveOfferCopy.lede(offer.step, offer.ticker),
                style = ThesisType.lede,
                color = hero.ink2,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
private fun OfferButton(offer: DeepDiveOffer, onBuy: () -> Unit, onCheckAgain: () -> Unit) {
    val wide = Modifier.fillMaxWidth()
    val buy = offer.price?.let(DeepDiveOfferCopy::buy) ?: DeepDiveOfferCopy.GETTING_PRICE
    when (offer.step) {
        OfferStep.Loading, OfferStep.Paying -> PrimaryButton(buy, onBuy, wide, enabled = false, loading = true)
        OfferStep.ForSale -> PrimaryButton(buy, onBuy, wide)
        OfferStep.Confirming -> Unit
        OfferStep.Pending, OfferStep.Unconfirmed -> PrimaryButton(DeepDiveOfferCopy.CHECK_AGAIN, onCheckAgain, wide)
        OfferStep.Unavailable -> PrimaryButton(DeepDiveOfferCopy.TRY_AGAIN, onCheckAgain, wide)
    }
}
