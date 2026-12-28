package com.thesis.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import com.thesis.mobile.ui.components.ArcSpinner
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.ThesisDivider
import com.thesis.mobile.ui.components.ThesisLink
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.components.drawGlow
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.components.enterRise
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.HeroUnderBars
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.RestoreTry
import com.thesis.mobile.ui.shell.exceptTop
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.OfferTokens
import com.thesis.mobile.ui.theme.ThesisMaterialTheme
import com.thesis.mobile.ui.theme.ThesisShape
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import kotlin.math.abs
import kotlin.random.Random

/**
 * The offer to buy the Deep Dive on one period of a company, in the place of the generation screen when the server asks for a payment
 * (docs/rebuild/DECISIONS.md D9; never while sales are off). A dark scene in both themes: the report's four tests as
 * warning lights ([WarningLights]), how many are on, the questions the report answers, and three of the company's own numbers. Which light is on is what
 * the report answers. [preview] is null until the server has answered, and the offer sells without it.
 * While a payment waits or could not be confirmed, the button only checks again: nobody is asked to pay twice.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DeepDiveOfferScreen(
    offer: DeepDiveOffer,
    onBuy: () -> Unit,
    onCheckAgain: () -> Unit,
    modifier: Modifier = Modifier,
    preview: OfferPreview? = null,
    padding: PaddingValues? = null,
    /** Looks a purchase up by its order number, and [restore] says how that goes; null hides the way in. */
    onRestore: ((order: String) -> Unit)? = null,
    restore: RestoreTry? = null,
) {
    var showsTerms by rememberSaveable { mutableStateOf(false) }
    var restores by rememberSaveable { mutableStateOf(false) }
    // The scene stays dark under the top bar at every scroll position: the text scrolls below the bar.
    if (padding != null) HeroUnderBars(collapsed = false)
    ThesisMaterialTheme(palette = InkDark) {
        Column(
            modifier
                .fillMaxSize()
                .background(OfferTokens.scene)
                .dust()
                .then(if (padding != null) Modifier.padding(padding.exceptTop()) else Modifier)
                .padding(top = padding?.calculateTopPadding() ?: ThesisSpace.headerTop),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .widthIn(max = ThesisSpace.contentMaxWidth)
                    .fillMaxWidth()
                    .padding(horizontal = ThesisSpace.xxl)
                    .padding(bottom = ThesisSpace.l),
                verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
            ) {
                Pitch(offer, preview)
                (offer.refusal ?: offer.notice?.let(DeepDiveOfferCopy::notice))?.let { InlineBanner(it, tone = BannerTone.Attention) }
                if (preview != null && preview.questions.isNotEmpty()) {
                    Questions(preview.questions, preview.company, preview.failed, Modifier.padding(top = ThesisSpace.l).enterRise())
                }
                if (preview != null) Numbers(preview, Modifier.padding(top = ThesisSpace.l).enterRise())
            }
            Column(
                Modifier
                    .widthIn(max = ThesisSpace.contentMaxWidth)
                    .fillMaxWidth()
                    .padding(horizontal = ThesisSpace.xxl, vertical = ThesisSpace.s),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                OfferButton(offer, onBuy, onCheckAgain)
                FlowRow(
                    Modifier.padding(top = ThesisSpace.xs),
                    horizontalArrangement = Arrangement.spacedBy(ThesisSpace.l, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        DeepDiveOfferCopy.payOnce(offer.period),
                        modifier = Modifier.align(Alignment.CenterVertically),
                        style = ThesisType.bodySmall,
                        color = LocalThesisPalette.current.ink2,
                    )
                    ThesisLink(DeepDiveOfferCopy.TERMS_TITLE, onClick = { showsTerms = true })
                    // Not while a payment runs or waits: then this purchase is the one that counts.
                    if (onRestore != null && offer.step.canRestore) {
                        ThesisLink(DeepDiveOfferCopy.RESTORE, onClick = { restores = true })
                    }
                }
            }
        }
    }
    if (restores && onRestore != null) RestorePurchaseDialog(restore, onRestore, onDismiss = { restores = false })
    if (showsTerms) {
        ThesisSheet(onDismissRequest = { showsTerms = false }, title = DeepDiveOfferCopy.TERMS_TITLE) {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                DeepDiveOfferCopy.terms(preview?.company ?: offer.ticker, offer.period).forEachIndexed { index, line ->
                    if (index > 0) ThesisDivider()
                    Text(
                        line,
                        modifier = Modifier.padding(vertical = ThesisSpace.m),
                        style = ThesisType.body,
                        color = LocalThesisPalette.current.ink2,
                    )
                }
            }
        }
    }
}

@Composable
private fun Pitch(offer: DeepDiveOffer, preview: OfferPreview?) {
    val p = LocalThesisPalette.current
    val headline = DeepDiveOfferCopy.headline(offer.step, preview)
    Text(
        DeepDiveOfferCopy.eyebrow(preview?.company ?: offer.ticker, offer.period).uppercase(),
        // The lamps' light ends inside this space: the page is cut at the top bar.
        modifier = Modifier.fillMaxWidth().padding(top = ThesisSpace.x3),
        style = ThesisType.eyebrow,
        color = p.accent,
        textAlign = TextAlign.Center,
    )
    WarningLights(preview?.failed, preview?.unknown ?: 0)
    LightsHeadline(
        headline,
        ThesisType.capped(ThesisType.display),
        Modifier.fillMaxWidth().semantics {
            heading()
            liveRegion = LiveRegionMode.Polite
        },
    )
    Text(
        DeepDiveOfferCopy.lede(offer.step, preview),
        modifier = Modifier.fillMaxWidth(),
        style = ThesisType.lede,
        color = p.ink2,
        textAlign = TextAlign.Center,
    )
    DeepDiveOfferCopy.noValue(offer.step, preview)?.let {
        Text(it, Modifier.fillMaxWidth(), style = ThesisType.body, color = p.ink, textAlign = TextAlign.Center)
    }
}

/** What the lights say, and under it, in gold italics, what makes people look further. */
@Composable
internal fun LightsHeadline(headline: DeepDiveOfferCopy.Headline, style: TextStyle, modifier: Modifier = Modifier) {
    Text(
        buildAnnotatedString {
            append(headline.says)
            headline.asks?.let {
                append('\n')
                withStyle(SpanStyle(color = OfferTokens.question, fontStyle = FontStyle.Italic)) { append(it) }
            }
        },
        modifier = modifier,
        style = style,
        color = LocalThesisPalette.current.ink,
        textAlign = TextAlign.Center,
    )
}

/** Up to three of the company's own numbers; one that is not reported has no row. */
@Composable
private fun Numbers(preview: OfferPreview, modifier: Modifier = Modifier) {
    val prefix = Fmt.currencyPrefix(preview.currency)
    val hundred = "${prefix}100"
    val rows = buildList {
        preview.sales?.let { add(DeepDiveOfferCopy.sales(preview.fiscalYear) to Fmt.money(it, preview.currency)) }
        preview.profitPer100?.let {
            val amount = prefix + Fmt.number(abs(it).toLong())
            add(
                if (it < 0) DeepDiveOfferCopy.LOST to DeepDiveOfferCopy.onEvery(amount, hundred)
                else DeepDiveOfferCopy.KEPT to DeepDiveOfferCopy.ofEvery(amount, hundred)
            )
        }
        if (preview.salesBefore != null && preview.salesBeforeYears != null) {
            add(DeepDiveOfferCopy.salesBefore(preview.salesBeforeYears) to Fmt.money(preview.salesBefore, preview.currency))
        }
    }
    val p = LocalThesisPalette.current
    Column(modifier) {
        rows.forEach { (name, value) ->
            ThesisDivider()
            Row(
                Modifier.fillMaxWidth().padding(vertical = ThesisSpace.m).semantics(mergeDescendants = true) {},
                horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(name, Modifier.weight(1f), style = ThesisType.body, color = p.ink2)
                Text(value, Modifier.weight(1f), style = ThesisType.subhead, color = p.ink, textAlign = TextAlign.End)
            }
        }
    }
}

@Composable
private fun OfferButton(offer: DeepDiveOffer, onBuy: () -> Unit, onCheckAgain: () -> Unit) {
    val buy = offer.price?.let { DeepDiveOfferCopy.buy(it, offer.product.isUpdate) } ?: DeepDiveOfferCopy.GETTING_PRICE
    when (offer.step) {
        OfferStep.Loading, OfferStep.Paying -> GoldButton(buy, onBuy, loading = true)
        OfferStep.ForSale -> GoldButton(buy, onBuy)
        OfferStep.Confirming -> Unit
        OfferStep.Pending, OfferStep.Unconfirmed -> GoldButton(DeepDiveOfferCopy.CHECK_AGAIN, onCheckAgain)
        OfferStep.Unavailable -> GoldButton(DeepDiveOfferCopy.TRY_AGAIN, onCheckAgain)
    }
}

/** The one gold button of the app: wide, with its own light under it. */
@Composable
internal fun GoldButton(text: String, onClick: () -> Unit, loading: Boolean = false) {
    val touch = remember { MutableInteractionSource() }
    val shape = ThesisShape.pill
    Box(
        Modifier
            .fillMaxWidth()
            .drawBehind {
                if (!loading) drawGlow(OfferTokens.buttonGlow, center, size.width * 0.6f, size.height * 1.4f, 1f)
            }
            .clickable(touch, indication = null, enabled = !loading, role = Role.Button, onClick = onClick)
            .semantics { if (loading) stateDescription = DeepDiveOfferCopy.LOADING }
            .thesisPress(touch, scale = true, shape = shape, enabled = !loading)
            .heightIn(min = OfferTokens.buttonHeight)
            .clip(shape)
            .background(Brush.linearGradient(*OfferTokens.button))
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            modifier = Modifier.alpha(if (loading) 0f else 1f),
            style = ThesisType.barTitle,
            color = OfferTokens.onButton,
            textAlign = TextAlign.Center,
        )
        if (loading) ArcSpinner(color = OfferTokens.onButton)
    }
}

/** A little gold dust in the air, always the same. */
private fun Modifier.dust(): Modifier = drawBehind {
    val random = Random(OfferTokens.DUST_COUNT)
    repeat(OfferTokens.DUST_COUNT) {
        val at = Offset(random.nextFloat() * size.width, random.nextFloat() * size.height)
        drawCircle(OfferTokens.dust, (0.4f + random.nextFloat() * 0.7f) * density, at, 0.08f + 0.3f * random.nextFloat())
    }
}
