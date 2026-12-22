package com.thesis.mobile.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertTrue
import org.junit.Test

/** Every coloured surface of Today reads at 4.5:1 with its ink, and lane words read on both page backgrounds. */
class TodayColorsTest {

    private fun ratio(a: Color, b: Color): Float {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05f) / (lo + 0.05f)
    }

    private fun reads(name: String, ink: Color, fill: Color) =
        assertTrue("$name is ${ratio(ink, fill)}:1", ratio(ink, fill) >= 4.5f)

    @Test
    fun inksReadOnTheirFills() = with(TodayColors) {
        (cards + listOf(storyNews, storyCompanies, storyComing, storyDates, storyDone, storyDay, storyDayPicked))
            .forEachIndexed { i, it -> reads("fill $i", it.ink, it.fill) }
        reads("empty day", storyDayQuiet, storyDates.fill)
    }

    @Test
    fun lanesReadInBothThemes() = with(TodayColors) {
        listOf("companies" to companies, "economy" to economy, "world" to world, "market" to market).forEach { (name, lane) ->
            reads("$name box", lane.box.ink, lane.box.fill)
            listOf(InkDark, PaperLight).forEach { p ->
                reads("$name on page", lane.text(p), p.bg)
                reads("$name on sheet", lane.text(p), p.surface)
            }
        }
    }
}
