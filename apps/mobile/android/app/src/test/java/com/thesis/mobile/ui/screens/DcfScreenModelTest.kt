package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.DcfCase
import com.thesis.mobile.model.DcfChoice
import com.thesis.mobile.model.DcfStart
import com.thesis.mobile.ui.components.SliderRange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Typing and showing the calculator's numbers. */
class DcfScreenModelTest {
    @Test
    fun aTypedNumberIsReadWithAPointOrAComma() {
        assertEquals(12.5, parseAmount("12.5")!!, 0.0)
        assertEquals("a Romanian keyboard", 12.5, parseAmount("12,5")!!, 0.0)
        assertEquals(255.25, parseAmount(" 255,25 ")!!, 0.0)
        assertEquals(1234.0, parseAmount("1,234")!!, 0.0)
        assertEquals(0.125, parseAmount("0,125")!!, 0.0)
        assertEquals(1234.5, parseAmount("1,234.5")!!, 0.0)
        assertEquals(1234.5, parseAmount("1.234,5")!!, 0.0)
        assertEquals(1234567.0, parseAmount("1,234,567")!!, 0.0)
        assertEquals(1234567.0, parseAmount("1.234.567")!!, 0.0)
        assertEquals(12.0, parseAmount("12.")!!, 0.0)
        assertEquals(-3.0, parseAmount("−3")!!, 0.0)
        listOf("", "-", ".", ",", "12a", "1e5", "NaN", "1-2").forEach { assertNull(it, parseAmount(it)) }
    }

    @Test
    fun aNumberIsShownAsAPersonWouldTypeIt() {
        assertEquals("102.4", plainAmount(102.386e9, 1e9))
        assertEquals("14776", plainAmount(14_776.353e6, 1e6))
        assertEquals("255", plainAmount(255.0, 1.0, digits = 6))
        assertEquals("5214.3", plainAmount(5214.30, 1.0, digits = 6))
        assertEquals("0.0123", plainAmount(12.3e6, 1e9))
        assertEquals("0", plainAmount(0.0, 1e9))
        assertEquals("", plainAmount(null, 1e9))
    }

    @Test
    fun whatIsShownReadsBackAsTheSameNumber() {
        listOf(102.386e9, 14.776353e9, 5214.30, 0.07).forEach { v ->
            val scale = if (v > 1e6) 1e9 else 1.0
            val shown = plainAmount(v, scale, digits = 9)
            assertEquals(shown, v / scale, parseAmount(shown)!!, 1e-9)
        }
    }

    @Test
    fun smallCompaniesAreTypedInMillions() {
        assertEquals(AmountUnit.Billions, AmountUnit.of(102e9, null))
        assertEquals(AmountUnit.Millions, AmountUnit.of(40e6, -200e6, null))
        assertEquals("a loss of billions", AmountUnit.Billions, AmountUnit.of(-23.7e9))
        assertEquals(AmountUnit.Billions, AmountUnit.of(null, null))
    }

    @Test
    fun aPriceKeepsItsCents() {
        assertEquals("$126.30", priceText(126.304, "USD"))
        assertEquals("$5,214.30", priceText(5214.30, "USD"))
        assertEquals("−€3.20", priceText(-3.2, "EUR"))
        assertEquals("+10%", shareChangeText(10.0))
        assertEquals("−10%", shareChangeText(-10.0))
        assertEquals("Same", shareChangeText(0.0))
    }

    private val start = DcfStart(2025, 100e9, true, 110e9, 6.1, 15e9, 60e9, 30e9)

    @Test
    fun theThreeCasesSitAroundTheCompanysOwnGrowth() {
        assertEquals(1, caseIndex(DcfCase(start, DcfChoice())))
        assertEquals(0, caseIndex(DcfCase(start, DcfChoice(growth = caseGrowths(start)[0]))))
        assertEquals(2, caseIndex(DcfCase(start, DcfChoice(growth = caseGrowths(start)[2]))))
        assertEquals(-1, caseIndex(DcfCase(start, DcfChoice(growth = 7.0))))
    }

    @Test
    fun aSliderOnlyTakesItsOwnSteps() {
        assertEquals(6.0, DcfRanges.growth.snap(6.1), 0.0)
        assertEquals(6.5, DcfRanges.growth.snap(6.6), 0.0)
        assertEquals(40.0, DcfRanges.growth.snap(400.0), 0.0)
        assertEquals(-20.0, DcfRanges.growth.snap(-99.0), 0.0)
        assertEquals(120, DcfRanges.growth.count)
        // Adding 0.1 many times leaves no dust.
        assertEquals(0.7, SliderRange(0.0, 1.0, 0.1).snap(0.1 * 7), 0.0)
        assertEquals(2.75, DcfRanges.terminal.snap(2.7), 0.0)
        assertEquals("the return always stays above the growth after year ten", true, DcfRanges.discount.min > DcfRanges.terminal.max)
    }

    @Test
    fun digitsOfOtherScriptsAreRead() {
        assertEquals(40.0, parseAmount("٤٠")!!, 0.0)
        assertEquals("Persian, with their own decimal mark", 12.5, parseAmount("۱۲٫۵")!!, 0.0)
        assertEquals("with their own mark for thousands", 1234567.0, parseAmount("١٬٢٣٤٬٥٦٧")!!, 0.0)
        assertEquals("Hindi", 12.5, parseAmount("१२.५")!!, 0.0)
    }
}
