package com.thesis.mobile.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Measures that only Today, its calendar and its story use; everything shared comes from [ThesisSpace]. */
object TodaySize {
    // ---- Company cards
    val cardCorner: Dp = 22.dp
    /** How far a card lies over the foot of the one before it. */
    val cardOverlap: Dp = 20.dp
    val cardMin: Dp = 76.dp
    val cardSide: Dp = 18.dp
    val cardCountMax: Dp = 130.dp
    val salesBar: Dp = 24.dp

    // ---- Days
    val tile: RoundedCornerShape = RoundedCornerShape(13.dp)
    val tileGap: Dp = 7.dp
    val tileMin: Dp = 66.dp
    val tileMinTall: Dp = 84.dp

    // ---- Calendar
    val dayColumn: Dp = 46.dp
    val laneGap: Dp = 6.dp
    val dayMin: Dp = 58.dp
    val boxRadius: Dp = 10.dp
    val box: RoundedCornerShape = RoundedCornerShape(boxRadius)
    val boxGap: Dp = 5.dp
    val boxSide: Dp = 7.dp

    // ---- Figures
    val column: Dp = 84.dp
    val columnTall: Dp = 170.dp
    val columnRadius: Dp = 8.dp
    val columnShape: RoundedCornerShape = RoundedCornerShape(topStart = columnRadius, topEnd = columnRadius)
    val barEnd: RoundedCornerShape = RoundedCornerShape(topEnd = 6.dp, bottomEnd = 6.dp)

    // ---- Story
    val storyFrame: RoundedCornerShape = RoundedCornerShape(topStart = cardCorner, topEnd = cardCorner)
    val storyBar: Dp = 5.dp
    val storyBarGap: Dp = 6.dp
    val storyDone: Dp = 96.dp

    /** The outline of a company card at its place in the stack. */
    fun card(last: Boolean): RoundedCornerShape {
        val foot = if (last) cardCorner else 0.dp
        return RoundedCornerShape(cardCorner, cardCorner, foot, foot)
    }
}
