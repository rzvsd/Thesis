package com.thesis.mobile.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Measures that only Today and its calendar use; everything shared comes from [ThesisSpace]. */
object TodaySize {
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
    val columnRadius: Dp = 8.dp
    val columnShape: RoundedCornerShape = RoundedCornerShape(topStart = columnRadius, topEnd = columnRadius)
}
