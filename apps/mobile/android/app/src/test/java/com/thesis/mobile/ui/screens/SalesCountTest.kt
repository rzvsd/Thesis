package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.FactPackFilingView
import com.thesis.mobile.model.FinancialAnalysisView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.IssuerView
import com.thesis.mobile.model.ReportFactPackView
import com.thesis.mobile.model.isRecounted
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * A company that has counted its sales anew (docs/rebuild/contract.md, `recounted_since`). The numbers are Honeywell's at the
 * SEC: it split a part off in 2026, and its report for Q3 2026 gives Q3 2025 again without that part.
 */
class SalesCountTest {
    private val zone: ZoneId = ZoneId.of("UTC")
    private val fmt = Fmt(Clock.fixed(Instant.parse("2026-12-26T09:00:00Z"), zone), zone, is24h = true)

    private fun quarter(year: Int, q: Int, sales: Double, count: Int, cashFlow: Double = 1e9, shares: Double = 317e6, shift: Long = 0) =
        FinancialHistoryRowView(
            period = "$year-Q$q", periodType = "quarterly", fiscalYear = year, fiscalQuarter = q, revenue = sales * 1e9,
            grossMargin = 38.0, operatingMargin = 21.0, netIncome = sales * 1e8, freeCashFlow = cashFlow, debtTotal = 30e9,
            cashAndEquivalents = 12e9, sharesOutstanding = shares,
            periodStart = LocalDate.of(year, q * 3 - 2, 1).plusMonths(shift).toString(),
            periodEnd = LocalDate.of(year, q * 3 - 2, 1).plusMonths(shift + 3).minusDays(1).toString(),
            recountedSince = count,
        )

    private val honeywell = listOf(
        quarter(2024, 3, 8.819, 1), quarter(2024, 4, 9.169, 1), quarter(2025, 1, 8.925, 1), quarter(2025, 2, 9.322, 1),
        quarter(2025, 3, 4.929, 0, cashFlow = 2.914e9), quarter(2025, 4, 9.758, 1), quarter(2026, 1, 9.143, 1),
        quarter(2026, 2, 9.719, 1), quarter(2026, 3, 4.994, 0, cashFlow = 0.4e9),
    )

    private fun company(ticker: String, name: String, rows: List<FinancialHistoryRowView>) = CompanyFactsView(
        ticker = ticker, companyName = name, keyNumbers = null, filings = emptyList(), secUnavailable = false,
        quarterHistory = rows, quarterHistoryCurrency = "USD",
    )

    private fun compare(vararg keys: String, companies: List<CompanyFactsView> = listOf(company("HON", "Honeywell Inc", honeywell))) =
        CompareNamesState(tickers = keys.toList(), isLoading = false, companies = companies.associateBy { it.ticker })

    // ---- Compare

    @Test
    fun growthNeedsBothQuartersCountedTheSameWay() {
        val (now, before) = compareNameColumns(compare("HON@Q", "HON@2025-Q3"), emptyMap())
        assertEquals("+1.3%", cellText(now, NameMetric.Growth))
        // 4.929 against 8.819 would be -44.1%; Honeywell's own report says +7.0%.
        assertEquals(Fmt.NOT_COMPUTED, cellText(before, NameMetric.Growth))
        assertEquals("$4.93B", cellText(before, NameMetric.Revenue))
        val second = compareNameColumns(compare("HON@2026-Q2"), emptyMap()).single()
        assertEquals("both counted the old way", "+4.3%", cellText(second, NameMetric.Growth))
    }

    @Test
    fun newSalesAndOldCashFlowGiveNoMargin() {
        val (now, before, old) = compareNameColumns(compare("HON@Q", "HON@2025-Q3", "HON@2026-Q2"), emptyMap())
        assertEquals("the newest stands as its own report counts it", "8.0%", cellText(now, NameMetric.Fcf))
        assertEquals("$2.91B over $4.93B is no margin", Fmt.NOT_COMPUTED, cellText(before, NameMetric.Fcf))
        assertEquals("$2.91B", cellText(before, NameMetric.FcfAmount))
        assertEquals("10.3%", cellText(old, NameMetric.Fcf))
        assertEquals("a margin of the same report stays", "21.0%", cellText(before, NameMetric.Operating))
    }

    @Test
    fun aLineUnderTheTableAndTheSourceSheetSayWhy() {
        val cols = compareNameColumns(compare("HON@Q", "HON@2025-Q3"), emptyMap())
        val line = recountNotes(cols).single()
        assertTrue(line, line.startsWith("Honeywell has since changed how it counts its sales"))
        assertTrue(line, line.contains("no sales growth and no free cash flow margin for Q3 2025"))
        assertTrue("nothing is missing in the rows shown", recountNotes(cols, listOf(NameMetric.Revenue)).isEmpty())
        assertTrue(recountNotes(cols.take(1)).isEmpty())
        assertEquals(ResearchCopy.RECOUNTED_WHY, compareNamesSource(cols[1], NameMetric.Growth, null).derivation)
        assertFalse(compareNamesSource(cols[0], NameMetric.Growth, null).derivation == ResearchCopy.RECOUNTED_WHY)
    }

    @Test
    fun aQuarterIsRecountedOnlyAfterOneThatIsStillCountedTheOldWay() {
        assertEquals(listOf("2025-Q3"), honeywell.filter { it.recountedSince == 0 && honeywell.isRecounted(it) }.map { it.period })
        assertFalse("one way of counting", honeywell.map { it.copy(recountedSince = 0) }.let { all -> all.any(all::isRecounted) })
        fun year(y: Int, count: Int) = FinancialHistoryRowView(period = "$y-FY", periodType = "annual", fiscalYear = y, revenue = 1e9, recountedSince = count)
        val years = listOf(year(2021, 1), year(2022, 1), year(2023, 0), year(2024, 0), year(2025, 0))
        assertEquals("a yearly report gives the two years before anew", listOf(2023, 2024), years.filter(years::isRecounted).map { it.fiscalYear })
    }

    @Test
    fun theChartLeavesOutWhatIsCountedTheOldWay() {
        val state = compare("HON@Q")
        val cols = compareNameColumns(state, emptyMap())
        val sales = metricSeries(state, cols)
        assertEquals("Q3 2025" to "Q3 2026", sales.labels.first() to sales.labels.last())
        assertEquals(listOf(4.929e9, null, null, null, 4.994e9), sales.series.single().values)
        assertEquals(listOf("Honeywell"), sales.recounted)
        assertEquals("100 to 101.3 needs a decimal on the scale", 1, scaleDecimals(sales, ChartView.Growth))
        val cash = metricSeries(state, cols, NameMetric.Cash)
        assertEquals("cash does not depend on it", 9, cash.series.single().values.size)
        assertTrue(cash.recounted.isEmpty())
    }

    @Test
    fun theChartPutsQuartersUnderEachOtherByTheirMonths() {
        // Apple's fiscal year starts in October, NVIDIA's at the end of January.
        fun rows(shift: Long) = (2025..2026).flatMap { y -> (1..4).map { quarter(y, it, 10.0 + it, 0, shift = shift) } }
        val all = listOf(company("AAPL", "Apple Inc.", rows(-3)), company("MSFT", "Microsoft Corp", rows(-6)), company("NVDA", "NVIDIA CORP", rows(-11)))
        val state = compare("AAPL@Q", "MSFT@Q", companies = all)
        val two = metricSeries(state, compareNameColumns(state, emptyMap()))
        assertTrue(two.byMonths)
        assertEquals(0, scaleDecimals(two, ChartView.Growth))
        assertEquals("Oct to Dec 2024" to "Apr to Jun 2026", two.labels.first() to two.labels.last())
        // October to December is Apple's first quarter and Microsoft's second.
        assertEquals(listOf(11e9, 12e9), two.series.map { it.values.first() })
        assertTrue("their quarters are calendar quarters", two.shifted.isEmpty())

        val three = compare("AAPL@Q", "NVDA@Q", companies = all).let { metricSeries(it, compareNameColumns(it, emptyMap())) }
        assertEquals(listOf(ShiftedQuarter("NVIDIA", "Nov 2025 to Jan 2026", "Oct to Dec 2025")), three.shifted)

        val alike = listOf(company("AAPL", "Apple Inc.", rows(-3)), company("ACN", "Another Inc", rows(-3)))
        val same = compare("AAPL@Q", "ACN@Q", companies = alike).let { metricSeries(it, compareNameColumns(it, emptyMap())) }
        assertFalse(same.byMonths)
        assertEquals("one name is true for both", "Q1 2025" to "Q4 2026", same.labels.first() to same.labels.last())
    }

    // ---- What changed

    private fun dive(period: String, vararg rows: FinancialHistoryRowView) = DeepDiveReportView(
        reportId = "r$period", ticker = "HON", generatedAt = "2026-12-01T08:00:00Z", signalValue = null, confidenceLabel = null,
        confidenceScore = null, sections = emptyList(), issuer = IssuerView("Honeywell Inc", null),
        financialAnalysis = FinancialAnalysisView(
            annualHistory = rows.filter { it.periodType == "annual" }, quarterlyHistory = rows.filter { it.periodType != "annual" },
        ),
        factPack = ReportFactPackView(FactPackFilingView("10-Q", period, null, null, null), emptyList(), rows.toList()),
    )

    private fun changed(newer: DeepDiveReportView, older: DeepDiveReportView) =
        (compareReportsModel(newer, older, fmt, zone) as ReportPair.Ready).model

    private fun CompareReportsModel.row(label: String) = table.rows.first { it.label == label }

    private val ownThird = quarter(2025, 3, 10.408, 0, cashFlow = 2.914e9)

    @Test
    fun theOlderQuarterTakesTheNumbersOfTheNewerDeepDive() {
        val m = changed(dive("2026-Q3", *honeywell.toTypedArray()), dive("2025-Q3", ownThird))
        assertEquals(listOf("$4.93B", "$4.99B"), m.row(ResearchCopy.ROW_REVENUE).values)
        assertEquals("+1.3%", m.row(ResearchCopy.ROW_REVENUE).delta)
        assertTrue(m.note, m.note!!.startsWith("Honeywell has since given other numbers for Q3 2025"))
        assertTrue(m.note, m.note!!.contains("sales of $4.93B instead of $10.4B"))
        // The cash flow of Q3 2025 still holds the part that left.
        assertEquals(Fmt.NOT_COMPUTED, m.row(ResearchCopy.ROW_FCF_FULL).delta)
        assertTrue(m.note, m.note!!.endsWith(ResearchCopy.NO_CASH_CHANGE))
        val source = compareReportsSource(m, 0, 0) {}!!
        assertEquals("the figure is in the newer Deep Dive", "Open the Q3 2026 Deep Dive", source.evidence.single().label)
    }

    @Test
    fun withoutTheOlderQuarterInTheNewerDeepDiveThereIsNoChange() {
        val m = changed(dive("2026-Q3", honeywell.last()), dive("2025-Q3", ownThird))
        assertEquals(listOf("$10.4B", "$4.99B"), m.row(ResearchCopy.ROW_REVENUE).values)
        assertTrue(m.table.rows.all { it.delta == Fmt.NOT_COMPUTED })
        assertTrue(m.raw.all { it.change == null })
        assertNull(m.headline)
        assertEquals(ResearchCopy.notInNewer("Q3 2025"), m.note)
    }

    @Test
    fun aQuarterStillCountedTheOldWayInTheNewerDeepDiveHasNoChange() {
        val m = changed(dive("2026-Q3", *honeywell.toTypedArray()), dive("2026-Q2", quarter(2026, 2, 9.719, 0)))
        assertEquals(Fmt.NOT_COMPUTED, m.row(ResearchCopy.ROW_REVENUE).delta)
        assertEquals(ResearchCopy.countedDifferently("Honeywell", "Q2 2026", "Q3 2026"), m.note)
    }

    @Test
    fun theSameNumbersInBothNeedNoNote() {
        val own = quarter(2026, 1, 9.143, 0)
        val m = changed(dive("2026-Q2", *honeywell.dropLast(1).map { it.copy(recountedSince = 0) }.toTypedArray()), dive("2026-Q1", own))
        assertEquals("+6.3%", m.row(ResearchCopy.ROW_REVENUE).delta)
        assertNull(m.note)
        // A stock split: the older quarter stands with the shares as the newer Deep Dive counts them.
        val split = changed(dive("2026-Q2", quarter(2026, 1, 9.143, 0, shares = 634e6), quarter(2026, 2, 9.719, 0, shares = 634e6)), dive("2026-Q1", own))
        assertEquals("0.0%", split.row(ResearchCopy.ROW_SHARES_FULL).delta)
        assertEquals(ResearchCopy.newerShares("Q1 2026"), split.note)
    }

    @Test
    fun yearsAreHeldAgainstEachOtherTheSameWay() {
        fun year(y: Int, sales: Double, count: Int = 0) =
            quarter(y, 4, sales, count, cashFlow = 5e9).copy(period = "$y-FY", periodType = "annual", fiscalQuarter = null)
        val newer = dive("2026-FY", year(2025, 20.1), year(2026, 21.0))
        val m = changed(newer, dive("2025-FY", year(2024, 34.7), year(2025, 37.4)))
        assertEquals("+4.5%", m.row(ResearchCopy.ROW_REVENUE).delta)
        assertEquals("2024 is not in the newer one", Fmt.NOT_COMPUTED, m.row(ResearchCopy.ROW_GROWTH).values.first())
        assertTrue(m.note, m.note!!.contains("sales of $20.1B instead of $37.4B"))
    }

    @Test
    fun aNumberThatThesisLeftOutIsNotCalledNotReported() {
        val older = quarter(2026, 1, 9.1, 0).copy(freeCashFlow = null, debtTotal = null, leftOut = listOf("capex"))
        val newer = quarter(2026, 2, 9.7, 0)
        val m = changed(dive("2026-Q2", older, newer), dive("2026-Q1", older))
        assertEquals("Not available yet", m.row(ResearchCopy.ROW_FCF_FULL).values.first())
        assertEquals("Not available yet", m.row(ResearchCopy.ROW_FCF_FULL).delta)
        assertEquals("Not reported", m.row(ResearchCopy.ROW_NET_CASH).values.first())
    }
}
