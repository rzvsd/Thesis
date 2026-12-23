package com.thesis.mobile.ui.theme

import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/** Measures, type and timing of what stands around the landscape and the cards on Today. */
object TodayPageTokens {
    // ---- Type
    private val headline = ThesisType.title.copy(fontSize = 38.sp, lineHeight = 40.sp)
    private val headlineNarrow = ThesisType.title.copy(fontSize = 34.sp, lineHeight = 36.sp)
    private val narrow = 390.dp
    /** The day's headline, on a page of this [width]. */
    fun headline(width: Dp): TextStyle = if (width < narrow) headlineNarrow else headline
    val section: TextStyle = ThesisType.headline.copy(fontSize = 27.sp, lineHeight = 30.sp)
    val sentence: TextStyle = ThesisType.lede.copy(lineHeight = 26.sp, lineBreak = LineBreak.Paragraph)
    val dayNumber: TextStyle = ThesisType.kpiValue.copy(fontSize = 21.sp, lineHeight = 23.sp)

    // ---- The five marks on the story's button
    val markWidth: Dp = 9.dp
    val markHeight: Dp = 4.dp
    val markGap: Dp = 3.dp
    const val MARKS = 5
    const val MARK_REST = 0.4f
    val storySide: Dp = 22.dp

    // ---- The busiest days
    val dayGap: Dp = 6.dp
    val barLow: Dp = 4.dp
    val barHigh: Dp = 92.dp
    val barCorner: Dp = 6.dp
    val barTop: Dp = 1.6.dp
    /** The cuts of a bar: how thick, and how far apart. */
    val cut: Dp = 0.9.dp
    val cutStep: Dp = 4.dp

    // ---- The end
    val endSeal: Dp = 96.dp
    val chevron: Dp = 8.dp
    val chevronLine: Dp = 1.6.dp

    // ---- Motion
    private const val WORD_MS = 520
    private const val WORD_STEP_MS = 45
    /** Part of the line height that letters such as "g" and "y" reach below it. */
    const val DESCENT = 0.12f
    /** A word starts this far below its place, as a share of its line. */
    const val WORD_FROM = 1.05f
    private fun headlineMs(words: Int) = WORD_MS + WORD_STEP_MS * (words - 1).coerceAtLeast(0)
    /** One clock for all words of a headline. */
    fun headlineRise(words: Int): AnimationSpec<Float> = tween(headlineMs(words), easing = LinearEasing)
    /** How far word [i] of [words] has come up when the headline's clock stands at [time] (0 to 1). */
    fun wordAt(i: Int, words: Int, time: Float): Float =
        TodayCardTokens.EaseOut.transform(((time * headlineMs(words) - i * WORD_STEP_MS) / WORD_MS).coerceIn(0f, 1f))

    /** The page is this far up when the ranges of the landscape have shifted as far as they go. */
    val liftOver: Dp = 300.dp
    /** The bead's way from the landscape to an empty line: slowly off, then it falls. */
    val BeadFlight: AnimationSpec<Float> = tween(620, easing = LinearEasing)

    private const val BAR_STEP_MS = 60L
    /** The bars grow one after the other. */
    suspend fun barWait(place: Int) = delay(place * BAR_STEP_MS)
    /** The bars grow, and the last seal is cut, once their top is this far into the window (from its top). */
    const val IN_SIGHT = 0.8f
}
