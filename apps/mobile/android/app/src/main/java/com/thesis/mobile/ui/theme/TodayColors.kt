package com.thesis.mobile.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/*
 * The colours of the Today page, its calendar and its one-minute story. Each fill comes with the ink that reads on it,
 * the same in both themes; only the words beside the fills follow the theme (TodayColorsTest checks the contrast).
 */

/** A coloured surface and the text on it. */
@Immutable
data class TodayFill(val fill: Color, val ink: Color) {
    /** Marks beside full-strength ones: an earlier bar, a step still to come, a hairline, a card's edge. Never text. */
    val half: Color get() = ink.copy(alpha = 0.5f)
    val faint: Color get() = ink.copy(alpha = 0.35f)
    val edge: Color get() = ink.copy(alpha = 0.25f)
}

/** A calendar lane: its boxes, and its name or a dashed box on the page background. */
@Immutable
data class TodayLane(val box: TodayFill, val onDark: Color, val onPaper: Color) {
    fun text(p: ThesisPalette): Color = if (p.isLight) onPaper else onDark
}

object TodayColors {
    private val Cream = Color(0xFFFFFDF8)
    private val Night = Color(0xFF1A2128)

    /** Company cards, in the order they are stacked. */
    val cards: List<TodayFill> = listOf(
        TodayFill(Color(0xFF8E3B22), Cream),
        TodayFill(Color(0xFF1F4E80), Cream),
        TodayFill(Color(0xFF0B6258), Cream),
        TodayFill(Color(0xFF5E3468), Cream),
        TodayFill(Color(0xFF6A4A14), Cream),
        TodayFill(Color(0xFF3F5222), Cream),
    )

    val companies = TodayLane(TodayFill(Color(0xFFE3BE78), Color(0xFF17120A)), Color(0xFFE3BE78), Color(0xFF70572F))
    val economy = TodayLane(TodayFill(Color(0xFF8FBDF0), Color(0xFF0A1420)), Color(0xFF8FBDF0), Color(0xFF1F5C99))
    val world = TodayLane(TodayFill(Color(0xFFD9A3E0), Color(0xFF1B0E1E)), Color(0xFFD9A3E0), Color(0xFF7A3F84))
    val market = TodayLane(TodayFill(Color(0xFF363636), Color(0xFFF2F2F0)), Color(0xFFBDBDB8), Color(0xFF47525E))

    val storyNews = TodayFill(Color(0xFF8E3B22), Cream)
    val storyCompanies = TodayFill(Color(0xFFF3E3C3), Night)
    val storyComing = TodayFill(Color(0xFF17395E), Cream)
    val storyDates = TodayFill(Color(0xFFD9B36A), Night)
    val storyDone = TodayFill(Color(0xFF1D3527), Cream)

    /** Behind the story's cards and the status bar, in both themes. */
    val storyFrame = Color(0xFF0A0A0A)

    /** The days on the story's gold card: with something on them, picked, and empty. */
    val storyDay = TodayFill(Color(0xFFFBEFD6), Night)
    val storyDayPicked = TodayFill(Night, Cream)
    val storyDayQuiet = Color(0xFF4A3712)

    /** Pale parts of the story's drawings. */
    val drawingPale = Color(0xFFF3C9A9)
    val drawingDark = Color(0xFF2B120B)
}
