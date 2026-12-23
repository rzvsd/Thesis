package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CardState
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.SealSpec
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/*
 * The seal on a company card: half of it hangs over the card's top right corner, and a band of light moves across it
 * with the page. At rest it is a picture (one image a frame, not fifty fine lines); it is only drawn line by line while
 * it is being cut.
 */

/** The finished seals of the cards, as pictures of the part a card shows. */
private object SealPictures {
    data class Key(val seal: SealSpec, val edge: SealEdge, val density: Float)

    private const val KEPT = 9
    private val pictures = object : LinkedHashMap<Key, ImageBitmap>(KEPT, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Key, ImageBitmap>) = size > KEPT
    }

    fun find(key: Key): ImageBitmap? = synchronized(pictures) { pictures[key] }

    suspend fun make(key: Key): ImageBitmap = find(key) ?: withContext(Dispatchers.Default) {
        val density = Density(key.density)
        val area = with(density) { shownSize() }
        ImageBitmap(area.width.toInt(), area.height.toInt()).also { picture ->
            CanvasDrawScope().draw(density, LayoutDirection.Ltr, Canvas(picture), area) {
                drawSeal(
                    key.seal, Offset(TodayCardTokens.seal.toPx() / 2f, TodayCardTokens.sealY.toPx()), TodayCardTokens.seal.toPx(),
                    TodayCardTokens.ink, TodayCardTokens.SEAL_STROKE, edge = key.edge,
                )
            }
            synchronized(pictures) { pictures[key] = picture }
        }
    }
}

/** What a card shows of its seal: everything left of its right edge and below its top. */
private fun Density.shownSize() = Size(
    (TodayCardTokens.seal / 2 + TodayCardTokens.sealX).toPx(),
    (TodayCardTokens.seal / 2 + TodayCardTokens.sealY).toPx(),
)

/** The ring a card's seal has when nothing moves. */
private fun restEdge(card: CompanyCard): SealEdge = when (card.state) {
    CardState.Waiting, CardState.Awaiting -> SealEdge.Waiting
    CardState.Arrived -> SealEdge.New(1f)
    CardState.Reading, CardState.NoSales -> SealEdge.None
}

@Composable
private fun rememberSealPicture(seal: SealSpec, edge: SealEdge): State<ImageBitmap?> {
    val key = SealPictures.Key(seal, edge, LocalDensity.current.density)
    val picture = remember(key) { mutableStateOf(SealPictures.find(key)) }
    LaunchedEffect(key) { if (picture.value == null) picture.value = SealPictures.make(key) }
    return picture
}

/** Makes the seals of [cards] ready, so that nothing has to be drawn line by line when they scroll into view. */
@Composable
internal fun PrepareSeals(cards: List<CompanyCard>) {
    val density = LocalDensity.current.density
    LaunchedEffect(cards, density) {
        cards.filter { it.seal.growth.isNotEmpty() }.forEach { SealPictures.make(SealPictures.Key(it.seal, restEdge(it), density)) }
    }
}

/**
 * The seal of [card] in its corner; put it at the top right, [centre] is where its middle lies from the left.
 *
 * [turn] 0 to 1 cuts all of it anew, [ring] 0 to 1 only the ring of a new quarter. [light] is where the page stands (0
 * to about 1.4), [place] the card's place in the stack. [dim] below 1 lets it lie behind words. All are read while
 * drawing.
 */
@Composable
internal fun CardSeal(card: CompanyCard, place: Int, dim: Float, turn: () -> Float, ring: () -> Float, light: () -> Float, modifier: Modifier = Modifier) {
    val seal = card.seal
    val edge = restEdge(card)
    val picture by rememberSealPicture(seal, edge)
    // The same seal without the ring that is about to be cut.
    val bare by rememberSealPicture(seal, if (card.state == CardState.Arrived) SealEdge.None else edge)
    Spacer(
        modifier
            .graphicsLayer {
                compositingStrategy = CompositingStrategy.Offscreen
                alpha = dim
            }
            .drawWithCache {
                val diameter = TodayCardTokens.seal.toPx()
                val centre = Offset(diameter / 2f, TodayCardTokens.sealY.toPx())
                val beam = Beam(diameter)
                onDrawBehind {
                    val cut = turn()
                    val share = if (edge is SealEdge.New) ring() else 1f
                    val whole = picture
                    val rings = bare
                    when {
                        cut < 1f || (whole == null && share >= 1f) -> {
                            if (cut < 1f && whole != null) drawImage(whole, alpha = ghost(cut))
                            drawSeal(seal, centre, diameter, TodayCardTokens.ink, TodayCardTokens.SEAL_STROKE, cut, ringAt(edge, minOf(share, cut)))
                        }
                        share >= 1f && whole != null -> drawImage(whole)
                        else -> {
                            if (rings != null) drawImage(rings)
                            else drawSeal(seal, centre, diameter, TodayCardTokens.ink, TodayCardTokens.SEAL_STROKE)
                            drawSealEdge(seal, centre, diameter, TodayCardTokens.ink, TodayCardTokens.SEAL_STROKE, ringAt(edge, share))
                        }
                    }
                    beam.at(light() * TodayCardTokens.LIGHT_TRAVEL + TodayCardTokens.LIGHT_FROM + place * TodayCardTokens.LIGHT_STEP) { from, brush ->
                        translate(from.x, from.y) { drawRect(brush, -from, size, blendMode = BlendMode.DstIn) }
                    }
                }
            },
    )
}

/** The seal that was there steps back at once, and goes while the new one is cut over it. */
private fun ghost(cut: Float): Float {
    val back = (cut / TodayCardTokens.SEAL_GHOST_AT).coerceAtMost(1f)
    return (1f - (1f - TodayCardTokens.SEAL_GHOST) * back) * (1f - cut)
}

private fun ringAt(edge: SealEdge, share: Float): SealEdge = if (edge is SealEdge.New) SealEdge.New(share) else edge

/** The band of light on a seal of [diameter] px: one fixed gradient that is moved, never made again. */
private class Beam(private val diameter: Float) {
    private val along = (TodayCardTokens.LIGHT_ANGLE / 180f * PI.toFloat()).let { Offset(cos(it), sin(it)) }
    /** How far the band travels, from one corner of the seal's square to the other. */
    private val length = diameter * (along.x + along.y)
    private val half = diameter * TodayCardTokens.LIGHT_HALF
    private val brush = Brush.linearGradient(
        0f to rest(0f), 0.25f to rest(0.5f), 0.5f to rest(1f), 0.75f to rest(0.5f), 1f to rest(0f),
        start = along * -half, end = along * half,
    )

    private fun rest(lit: Float) = Color.Black.copy(alpha = TodayCardTokens.SEAL_REST + (1f - TodayCardTokens.SEAL_REST) * lit)

    /** The middle of the band when it has come [share] of the way, and the gradient around it. */
    inline fun at(share: Float, draw: (Offset, Brush) -> Unit) {
        val middle = Offset(diameter / 2f, TodayCardTokens.sealY.value / TodayCardTokens.seal.value * diameter)
        draw(middle + along * ((share - 0.5f) * length), brush)
    }
}
