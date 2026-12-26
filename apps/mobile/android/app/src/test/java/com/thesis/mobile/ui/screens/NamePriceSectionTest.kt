package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.MonthPriceView
import com.thesis.mobile.model.PriceAgainstProfit
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NamePriceSectionTest {
    private fun prices(months: Int, price: (Int) -> Double = { 100.0 + it }) = CompanyPricesView(
        "ZED",
        (0 until months).map { MonthPriceView(LocalDate.of(2026, 11, 27).minusMonths((months - 1 - it).toLong()), price(it)) },
    )

    private fun labels(months: Int) = priceSpans(prices(months)).map { it.label }

    @Test fun offersOnlyTheTimeThereIs() {
        assertEquals(listOf("1 year", "5 years", "10 years"), labels(121))
        assertEquals(listOf("1 year", "5 years", "All"), labels(100))
        assertEquals(listOf("1 year", "All"), labels(30))
        assertEquals(listOf("All"), labels(12))
        assertEquals(listOf("1 year"), labels(13))
    }

    @Test fun theHeadlineSaysTheChangeAndTheTime() {
        val ten = priceSpans(prices(121) { if (it == 0) 10.0 else if (it == 120) 128.7 else 50.0 })
        assertEquals("Up 1,187% in ten years", priceHeadline(ten.last()))
        assertEquals("Down 50% since June 2024", priceHeadline(priceSpans(prices(30) { if (it == 29) 50.0 else 100.0 }).last()))
        assertEquals("About the same as five years ago", priceHeadline(priceSpans(prices(121) { 7.0 })[1]))
        assertEquals("About the same as in June 2024", priceHeadline(priceSpans(prices(30) { 7.0 }).last()))
    }

    @Test fun theTilesSayWhatWasDivided() {
        val times = PriceAgainstProfit.Times(39.9, 358.54, 8.98)
        val both = profitTiles(prices(121).copy(profitNow = times, profitFiveYearsAgo = PriceAgainstProfit.Loss)).map { it.first }
        assertEquals("39.9 times", both[0].value)
        assertEquals("\$358.54 against \$8.98 a share", both[0].reference)
        assertEquals("Does not apply", both[1].value)
        assertTrue(profitTiles(prices(121).copy(profitFiveYearsAgo = times)).isEmpty())
    }
}
