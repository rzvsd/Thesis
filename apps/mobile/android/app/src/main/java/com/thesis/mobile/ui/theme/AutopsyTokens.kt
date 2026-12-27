package com.thesis.mobile.ui.theme

import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Measures of "What happened since I bought?": the price line with the purchase on it, the price in parts, the timeline. */
object AutopsyTokens {
    val chartHeight: Dp = 172.dp
    val chartLine: Dp = 2.25.dp
    val chartLineBefore: Dp = 1.5.dp
    val purchaseDot: Dp = 5.dp
    val endDot: Dp = 4.dp
    val dotRing: Dp = 2.dp
    val labelGap: Dp = 6.dp
    /** The row under the price line where warning signs are marked. */
    val signLane: Dp = 18.dp
    val signMark: Dp = 7.dp
    val dash: Dp = 4.dp

    /** A bar of the price in parts. */
    val partBar: Dp = 14.dp
    val partRadius: Dp = 3.dp

    /** The line down the timeline, and its marks. */
    val railWidth: Dp = 20.dp
    val railMark: Dp = 9.dp
    /** From the top of a row to the middle of its first line. */
    val railMarkTop: Dp = 11.dp

    const val AREA_ALPHA = 0.22f
    const val BEFORE_ALPHA = 0.55f

    fun dashes(px: Float): PathEffect = PathEffect.dashPathEffect(floatArrayOf(px, px))
}
