package com.thesis.mobile.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/*
 * The colours of the Today page and its calendar (the cards', the landscape's and the story's are in their own files).
 * Each fill comes with the ink that reads on it (TodayColorsTest checks the contrast).
 */

/** A coloured surface and the text on it. */
@Immutable
data class TodayFill(val fill: Color, val ink: Color)

/** A calendar lane: its boxes, and its name or a dashed box on the page background. */
@Immutable
data class TodayLane(private val box: TodayFill, val onDark: Color, val onPaper: Color, private val boxOnPaper: TodayFill = box) {
    fun box(p: ThesisPalette): TodayFill = if (p.isLight) boxOnPaper else box
    fun text(p: ThesisPalette): Color = if (p.isLight) onPaper else onDark
}

object TodayColors {
    private val Cream = Color(0xFFFFFDF8)

    val companies = TodayLane(TodayFill(Color(0xFFE3BE78), Color(0xFF17120A)), Color(0xFFE3BE78), Color(0xFF70572F))
    val economy = TodayLane(TodayFill(Color(0xFF8FBDF0), Color(0xFF0A1420)), Color(0xFF8FBDF0), Color(0xFF1F5C99))
    val world = TodayLane(TodayFill(Color(0xFFD9A3E0), Color(0xFF1B0E1E)), Color(0xFFD9A3E0), Color(0xFF7A3F84))
    val market = TodayLane(TodayFill(Color(0xFF363636), Color(0xFFF2F2F0)), Color(0xFFBDBDB8), Color(0xFF47525E), boxOnPaper = TodayFill(Color(0xFFE2DCCF), Color(0xFF39424C)))

    /** The button that opens the story. */
    val storyOnDark = TodayFill(Color(0xFFD9B36A), Color(0xFF17120A))
    val storyOnPaper = TodayFill(Color(0xFF70572F), Cream)
    fun story(p: ThesisPalette): TodayFill = if (p.isLight) storyOnPaper else storyOnDark
}
