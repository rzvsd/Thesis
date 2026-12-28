package com.thesis.mobile.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The expected values come from the Deep Dive's own model (dcf.ts) on the same sample rows (testdata_apple.ts). */
class DcfTest {

    private fun year(
        fy: Int,
        fcf: Double?,
        revenue: Double? = null,
        shares: Double? = 14.78e9,
        cash: Double? = 132.42e9,
        debt: Double? = 98.657e9,
        netIncome: Double? = null,
    ) = FinancialHistoryRowView(
        period = "$fy-FY", periodType = "annual", fiscalYear = fy, revenue = revenue, freeCashFlow = fcf,
        netIncome = netIncome, sharesOutstanding = shares, cashAndEquivalents = cash, debtTotal = debt,
    )

    private val apple = listOf(
        year(2020, 73.365e9), year(2021, 92.953e9), year(2022, 111.443e9),
        year(2023, 99.584e9), year(2024, 108.807e9), year(2025, 98.767e9),
    )

    private val inputs = DcfInputs(startCash = 102.386e9, shares = 14.78e9, netCash = 33.763e9, growth = 6.1)

    @Test
    fun `gives the same value per share as the Deep Dive`() {
        assertEquals(126.30, Dcf.value(inputs)!!.perShare, 0.005)
        assertEquals(101.47, Dcf.value(inputs.copy(growth = 2.1))!!.perShare, 0.005)
        assertEquals(156.96, Dcf.value(inputs.copy(growth = 10.1))!!.perShare, 0.005)
        assertEquals(172.38469, Dcf.value(inputs.copy(growth = 6.0, discount = 8.0, terminal = 3.0))!!.perShare, 1e-4)
        val path = Dcf.value(inputs)!!.path
        assertEquals(10, path.size)
        assertEquals(108.631546e9, path.first(), 1.0)
        assertEquals(166.965542590e9, path.last(), 1.0)
    }

    @Test
    fun `the parts add up to the total`() {
        val r = Dcf.value(inputs)!!
        assertEquals(r.total, r.firstYears + r.later + inputs.netCash, 1.0)
        assertEquals(r.total / inputs.shares, r.perShare, 1e-9)
    }

    @Test
    fun `finds the growth a price counts on`() {
        assertEquals(14.6086, Dcf.growthInPrice(inputs, 200.0)!!, 1e-3)
        assertNull(Dcf.growthInPrice(inputs, 1000.0))
        assertNull(Dcf.growthInPrice(inputs, 0.0))
    }

    @Test
    fun `has no answer without shares or when growth for good beats the discount rate`() {
        assertNull(Dcf.value(inputs.copy(shares = 0.0)))
        assertNull(Dcf.value(inputs.copy(discount = 2.5)))
        assertNull(Dcf.value(inputs.copy(growth = Double.NaN)))
    }

    @Test
    fun `starts from the company's own years`() {
        val start = dcfStart(apple.shuffled())!!
        assertEquals(2025, start.fiscalYear)
        assertEquals(102.386e9, start.startCash!!, 1.0)
        assertEquals(6.1, start.growth!!, 1e-9)
        assertEquals(33.763e9, DcfCase(start, DcfChoice()).netCash, 1.0)
        assertEquals(126.30, DcfCase(start, DcfChoice()).result!!.perShare, 0.005)
    }

    @Test
    fun `gives no starting cash when a year is missing or below zero`() {
        val negative = apple.dropLast(1) + year(2025, -23.7e9, netIncome = 12e9)
        val start = dcfStart(negative)!!
        assertNull(start.startCash)
        assertTrue(start.cashOnRecord)
        assertEquals(12e9, start.netIncome!!, 0.0)
        assertNull(DcfCase(start, DcfChoice()).result)
        assertNotNull(DcfCase(start, DcfChoice(startCash = 12e9)).result)

        assertNull(dcfStart(apple.filter { it.fiscalYear != 2024 })!!.startCash)
        assertFalse(dcfStart(listOf(year(2025, null)))!!.cashOnRecord)
        assertNull(dcfStart(emptyList()))
    }

    @Test
    fun `past growth falls back to sales and stays inside its limits`() {
        val sales = (2020..2025).map { year(it, null, revenue = 100e9 * Math.pow(1.4, (it - 2020).toDouble())) }
        assertEquals(15.0, dcfStart(sales)!!.growth!!, 0.0)
        // The start is held back; what it is compared with is the real past.
        assertEquals(40.0, dcfStart(sales)!!.past!!.rate, 1e-9)
        assertFalse(dcfStart(sales)!!.past!!.ofCash)
        assertEquals(1, dcfStart(sales.takeLast(2))!!.past!!.years)
        val young = listOf(year(2024, null, revenue = 100e9), year(2025, null, revenue = 104e9))
        assertEquals(4.0, dcfStart(young)!!.growth!!, 1e-9)
    }

    @Test
    fun `a debt the company does not report counts as none`() {
        val start = dcfStart(listOf(year(2025, 1e9, cash = 5e9, debt = null)))
        assertEquals(5e9, DcfCase(start, DcfChoice()).netCash, 0.0)
        assertEquals(2e9, DcfCase(start, DcfChoice(debt = 3e9)).netCash, 0.0)
    }

    @Test
    fun `more shares make each one worth less and the whole company the same`() {
        val start = dcfStart(apple)
        val before = DcfCase(start, DcfChoice()).result!!
        val after = DcfCase(start, DcfChoice(shareChange = 10.0)).result!!
        assertEquals(before.total, after.total, 1.0)
        assertEquals(before.perShare / 1.1, after.perShare, 1e-6)
    }

    @Test
    fun `price and market cap follow each other through the shares`() {
        val start = dcfStart(apple)
        val typedPrice = DcfCase(start, DcfChoice(price = 200.0))
        assertEquals(200.0 * 14.78e9, typedPrice.marketCap!!, 1.0)
        val typedCap = DcfCase(start, DcfChoice(marketCap = 2.956e12, shareChange = 100.0))
        assertEquals(100.0, typedCap.price!!, 1e-6)
        // 200 against a value of 126.30.
        assertEquals(58.35, typedPrice.priceGap!!, 0.05)
        assertEquals(14.6086, typedPrice.growthInPrice!!, 1e-3)
        assertNull(DcfCase(start, DcfChoice()).priceGap)
        assertNull(DcfCase(start, DcfChoice()).priceOverReach)
        assertEquals(true, DcfCase(start, DcfChoice(price = 5000.0)).priceOverReach)
        assertEquals(false, DcfCase(start, DcfChoice(price = 1.0)).priceOverReach)
    }

    @Test
    fun `a company worth less than its debts has no price gap`() {
        val case = DcfCase(dcfStart(apple), DcfChoice(debt = 5e12, price = 10.0))
        assertTrue(case.result!!.perShare < 0)
        assertNull(case.priceGap)
    }
}
