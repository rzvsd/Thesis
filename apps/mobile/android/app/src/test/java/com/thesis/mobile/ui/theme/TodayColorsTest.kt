package com.thesis.mobile.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertTrue
import org.junit.Test

/** Every coloured surface of Today and its story reads at 4.5:1 with its ink, and lane words read on both page backgrounds. */
class TodayColorsTest {

    private fun ratio(a: Color, b: Color): Float {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05f) / (lo + 0.05f)
    }

    private fun reads(name: String, ink: Color, fill: Color) =
        assertTrue("$name is ${ratio(ink, fill)}:1", ratio(ink, fill) >= 4.5f)

    @Test
    fun inksReadOnTheirFills() {
        listOf(TodayColors.storyOnDark, TodayColors.storyOnPaper).forEach { reads("story button", it.ink, it.fill) }
        TodayCardTokens.tones.forEachIndexed { i, tones ->
            listOf(tones.light, tones.deep).forEach { reads("card $i", TodayCardTokens.inkSoft.compositeOver(it), it) }
        }
    }

    @Test
    fun theStoryReadsOnBothEndsOfEachPage() = with(TodayStoryColors) {
        all.forEachIndexed { i, look ->
            reads("page $i, top", ink, look.top)
            reads("page $i, foot", ink, look.foot)
            // The button is pale with the page's dark on it; words and marks in a drawing are in its line colour.
            reads("page $i, button", look.top, ink)
            reads("page $i, drawing", line, look.foot)
        }
        reads("the tick", gold, hub)
    }

    @Test
    fun lanesReadInBothThemes() = with(TodayColors) {
        listOf("companies" to companies, "economy" to economy, "world" to world, "market" to market).forEach { (name, lane) ->
            listOf(InkDark, PaperLight).forEach { p ->
                reads("$name box", lane.box(p).ink, lane.box(p).fill)
                reads("$name on page", lane.text(p), p.bg)
                reads("$name on sheet", lane.text(p), p.surface)
            }
        }
    }
}
