package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import com.thesis.mobile.ui.theme.LandSize
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.TodayPageTokens
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.flow.collectLatest

/* What moves on the Today page itself: the headline's words, and the gold bead on its way to a card. */

/** A headline whose words come up from under their lines, one after the other, once for each [text]. */
@Composable
internal fun RisingText(text: String, style: TextStyle, color: Color, modifier: Modifier = Modifier) {
    val reduced = LocalReducedMotion.current
    var risen by rememberSaveable { mutableStateOf<String?>(null) }
    val words = remember(text) { Word.findAll(text).map { it.range }.toList() }
    val clock = remember(text) { Animatable(if (reduced || risen == text) 1f else 0f) }
    LaunchedEffect(clock, reduced) {
        if (reduced) clock.snapTo(1f) else clock.animateTo(1f, TodayPageTokens.headlineRise(words.size))
        risen = text
    }
    var laid by remember { mutableStateOf<TextLayoutResult?>(null) }
    Text(
        text,
        modifier.drawWithContent {
            val time = clock.value
            val lines = laid?.takeIf { it.layoutInput.text.text == text }
            when {
                time >= 1f -> drawContent()
                lines != null -> words.forEachIndexed { i, word ->
                    drawWord(lines, word, TodayPageTokens.wordAt(i, words.size, time))
                }
            }
        },
        style = style,
        color = color,
        onTextLayout = { laid = it },
    )
}

private val Word = Regex("\\S+")

/** One [word] of the text, [up] (0 to 1) of the way to its place and cut off at the foot of its line. */
private fun ContentDrawScope.drawWord(lines: TextLayoutResult, word: IntRange, up: Float) {
    if (up <= 0f) return
    val from = lines.getBoundingBox(word.first)
    val to = lines.getBoundingBox(word.last)
    val height = from.height
    val foot = to.bottom + height * TodayPageTokens.DESCENT
    clipRect(minOf(from.left, to.left), from.top, maxOf(from.right, to.right), foot) {
        translate(top = (1f - up) * height * TodayPageTokens.WORD_FROM) { this@drawWord.drawContent() }
    }
}

/**
 * The bead that leaves the landscape and lands on the empty line of a card whose sales have just arrived; the card then
 * engraves them. It lies over the page: [top] is where the page starts under its bar, in px.
 */
@Composable
internal fun FlyingBead(land: TodayLandState, engraving: CardEngraving, top: Float) {
    val way = remember { Animatable(0f) }
    var from by remember { mutableStateOf<Offset?>(null) }
    var here by remember { mutableStateOf(Offset.Zero) }
    var width by remember { mutableStateOf(0f) }
    LaunchedEffect(engraving) {
        snapshotFlow { engraving.rule != null }.collectLatest { isWanted ->
            from = null
            if (!isWanted) return@collectLatest
            way.snapTo(0f)
            // The landscape may have scrolled away: then the bead comes in from under the bar.
            val start = land.beadInRoot() ?: Offset(here.x + width * LandSize.BEAD, 0f)
            from = start.copy(y = start.y.coerceAtLeast(here.y + top))
            way.animateTo(1f, TodayPageTokens.BeadFlight)
            engraving.start()
        }
    }
    Spacer(
        Modifier
            .fillMaxSize()
            .onGloballyPositioned {
                here = it.positionInRoot()
                width = it.size.width.toFloat()
            }
            .drawWithCache {
                val bead = GoldBead(this)
                onDrawBehind {
                    val start = from ?: return@onDrawBehind
                    val end = engraving.rule ?: return@onDrawBehind
                    val t = way.value
                    val across = FastOutSlowInEasing.transform(t)
                    bead.draw(this, Offset(lerp(start.x, end.x, across), lerp(start.y, end.y, t * t)) - here, 1f)
                }
            },
    )
}
