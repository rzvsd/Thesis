package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompanyFilingView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.FinancialAnalysisView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.model.ValueDisciplineView
import com.thesis.mobile.model.ValueTrapWarningView
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Compare on chosen years or quarters (docs/rebuild/DECISIONS.md D21): columns, words, months and the chart. */
class ComparePeriodsTest {
    private val zone: ZoneId = ZoneId.of("UTC")
    private val fmt = Fmt(Clock.fixed(Instant.parse("2026-12-26T09:00:00Z"), zone), zone, is24h = true)

    private fun row(year: Int, quarter: Int?, revenue: Double, end: LocalDate) = FinancialHistoryRowView(
        period = if (quarter == null) "$year-FY" else "$year-Q$quarter",
        periodType = if (quarter == null) "annual" else "quarterly", fiscalYear = year, fiscalQuarter = quarter,
        revenue = revenue, grossMargin = 40.0, operatingMargin = 20.0 + year % 10, netIncome = revenue / 5, freeCashFlow = revenue / 10,
        debtTotal = 5e9, cashAndEquivalents = 8e9, sharesOutstanding = 1e9, periodEnd = end.toString(),
        filed = end.plusDays(34).toString(),
    )

    /** Years to 2026 and the quarters of 2025 and 2026; the fiscal year ends in [month]. */
    private fun company(ticker: String, name: String, month: Int, base: Double) = CompanyFactsView(
        ticker = ticker, companyName = name, keyNumbers = null,
        filings = listOf(
            CompanyFilingView("q", "10-Q", "Quarterly report", "2026-07-31T21:00:00Z", "https://www.sec.gov/q3"),
            CompanyFilingView("k", "10-K", "Annual report", "2026-10-31T21:00:00Z", "https://www.sec.gov/k"),
        ),
        secUnavailable = false,
        history = (2023..2026).map { row(it, null, base * (it - 2020), LocalDate.of(it, month, 28)) },
        historyCurrency = "USD",
        quarterHistory = (2025..2026).flatMap { y ->
            (1..4).map { q -> row(y, q, base / 4 * (y - 2020) + q, LocalDate.of(y, month, 28).minusMonths(3L * (4 - q))) }
        },
        quarterHistoryCurrency = "USD",
    )

    private val apple = company("AAPL", "Apple Inc.", 9, 100e9)
    private val microsoft = company("MSFT", "Microsoft Corp", 6, 80e9)

    private fun state(vararg keys: String) = CompareNamesState(
        tickers = keys.toList(), isLoading = false, companies = mapOf("AAPL" to apple, "MSFT" to microsoft),
    )

    private fun columns(vararg keys: String) = compareNameColumns(state(*keys), emptyMap())
    private fun headers(vararg keys: String) = compareNamesTable(columns(*keys)).columns.map { it.period.replace('\n', ' ') }

    @Test
    fun aColumnIsACompanyInOneYearOrOneQuarter() {
        assertEquals(listOf("Apple 2026", "Microsoft 2026"), headers("AAPL", "MSFT"))
        assertEquals(listOf("Apple Q4 2026", "Microsoft Q2 2025"), headers("AAPL@Q", "MSFT@2025-Q2"))
        assertEquals(listOf("Apple 2026", "Apple 2025"), headers("AAPL", "AAPL@2025-FY"))
        assertEquals("a year never stands beside a quarter", listOf("Apple 2026"), headers("AAPL", "MSFT@Q"))
        assertEquals("the newest asked for twice is one column", listOf("Apple 2026"), headers("AAPL", "AAPL@2026-FY"))
        // Past three columns a phone has no room for names.
        assertEquals("AAPL 2023", headers("MSFT", "AAPL", "AAPL@2025-FY", "AAPL@2024-FY", "AAPL@2023-FY").last())
    }

    @Test
    fun growthIsAgainstTheSamePeriodAYearBefore() {
        val (now, before) = columns("AAPL", "AAPL@2025-FY")
        assertEquals(Fmt.signedPct(20.0), cellText(now, NameMetric.Growth))
        assertEquals(Fmt.signedPct(25.0), cellText(before, NameMetric.Growth))
        val quarter = columns("AAPL@2026-Q2").single()
        assertEquals((150e9 + 2) / (125e9 + 2) * 100 - 100, quarter.figures!!.revenueGrowthPct.value!!, 1e-9)
        assertEquals("no year before on record", Fmt.NOT_COMPUTED, cellText(columns("AAPL@2025-Q2").single(), NameMetric.Growth))
        assertEquals("a year the company has no numbers for", Fmt.NOT_DISCLOSED, cellText(columns("AAPL@2019-FY").single(), NameMetric.Revenue))
        assertEquals(listOf("Apple 2019"), headers("AAPL@2019-FY"))
    }

    @Test
    fun anEmptyNumberOfAQuarterIsAGapOnOurSide() {
        val gaps = apple.copy(
            history = apple.history.map { it.copy(revenue = null, debtTotal = null) },
            quarterHistory = apple.quarterHistory.map { it.copy(revenue = null, grossMargin = null, debtTotal = null) },
        )
        fun cell(key: String, metric: NameMetric) =
            cellText(compareNameColumns(state(key).copy(companies = mapOf("AAPL" to gaps)), emptyMap()).single(), metric)
        for (metric in listOf(NameMetric.Revenue, NameMetric.Growth, NameMetric.Gross, NameMetric.Fcf, NameMetric.NetCash)) {
            assertEquals(metric.name, "Not available yet", cell("AAPL@2026-Q2", metric))
        }
        assertEquals("Not reported", cell("AAPL", NameMetric.Revenue))
        assertEquals("Not reported", cell("AAPL", NameMetric.Debt))
    }

    @Test
    fun quartersTheSecDidNotGiveJustNowDidNotLoad() {
        val down = state("MSFT@Q", "AAPL@Q").copy(companies = mapOf("AAPL" to apple.copy(quarterHistory = emptyList(), secUnavailable = true), "MSFT" to microsoft))
        val column = compareNameColumns(down, emptyMap()).last()
        assertTrue(column.loadFailed)
        assertEquals("Not available yet", cellText(column, NameMetric.Revenue))
        assertFalse("its years are there", compareNameColumns(down.copy(tickers = listOf("AAPL", "MSFT")), emptyMap()).any { it.loadFailed })
        val none = down.copy(companies = down.companies + ("AAPL" to apple.copy(quarterHistory = emptyList())))
        assertFalse("a company that reports only years", compareNameColumns(none, emptyMap()).last().loadFailed)
    }

    @Test
    fun oneCompanyTwiceHasNoMedianAndIsNamedWithItsYear() {
        val cols = columns("AAPL", "AAPL@2025-FY")
        val table = compareNamesTable(cols)
        assertNull(table.deltaHeader)
        assertTrue(table.rows.all { it.delta == null })
        assertEquals("Apple 2026 has the highest operating margin of the two", compareNamesHeadline(cols))
        assertEquals(listOf("Apple 2026", "Apple 2025"), compareTitles(state("AAPL", "AAPL@2025-FY"), cols))
        val tsv = compareNamesTsv(cols, fmt, zone).lines()
        assertEquals("Number\tApple\tApple", tsv[0])
        assertEquals("Report\tYearly report, filed 1 Nov 2026\tYearly report, filed 1 Nov 2025", tsv[2])
        assertEquals(ResearchCopy.MEDIAN, compareNamesTable(columns("AAPL", "MSFT")).deltaHeader)
    }

    @Test
    fun differentMonthsAreSaidOnlyWhenTheyDiffer() {
        assertEquals("Not the same months: Oct 2025 to Sep 2026 for Apple; Jul 2025 to Jun 2026 for Microsoft.", monthsNote(columns("AAPL", "MSFT")))
        assertEquals("Not the same months: Jan to Mar 2026 for Apple; Oct to Dec 2025 for Microsoft.", monthsNote(columns("AAPL@2026-Q2", "MSFT@2026-Q2")))
        assertEquals(ResearchCopy.sameMonths("Jan to Mar 2026"), monthsNote(columns("AAPL@2026-Q2", "MSFT@2026-Q3")))
        assertNull("one company's years run on", monthsNote(columns("AAPL", "AAPL@2024-FY")))
        val same = state("AAPL", "KO").copy(companies = mapOf("AAPL" to apple, "KO" to company("KO", "Coca-Cola Co", 9, 40e9)))
        assertNull(monthsNote(compareNameColumns(same, emptyMap())))
    }

    @Test
    fun theScoreIsOnlyThatOfADeepDiveOnExactlyThatYear() {
        val score = ValueDisciplineView(
            score = 4, maxScore = 6, availableSignals = 6, completeness = "", contextLabel = "", interpretation = "", doesNotProve = "",
            valueTrapWarning = ValueTrapWarningView(false, ""),
        )
        val dive = ReportSummaryView("r25", "AAPL", "Apple Inc.", "2026-12-01T08:00:00Z", "2025-FY", null, null, emptyList(), score)
        val s = state("AAPL", "AAPL@2025-FY").copy(dives = mapOf("AAPL@2025-FY" to dive), withDeepDive = setOf("AAPL"))
        val (now, before) = compareNameColumns(s, mapOf("AAPL@2025-FY" to score))
        assertEquals(Fmt.NOT_COMPUTED, cellText(now, NameMetric.Discipline))
        assertEquals("4 of 6", cellText(before, NameMetric.Discipline))
        assertEquals(listOf(null, "r25"), listOf(now.reportId, before.reportId))
        assertTrue("it has a Deep Dive, so none is offered", now.hasReport)
        val quarters = compareNameColumns(state("AAPL@Q", "MSFT@Q"), mapOf("AAPL@Q" to score))
        assertFalse(NameMetric.Discipline in shownMetrics(quarters))
    }

    @Test
    fun aFigureOpensTheReportOfItsOwnPeriod() {
        fun url(key: String) = columns(key).single().filingUrl
        assertEquals("https://www.sec.gov/k", url("AAPL"))
        assertNull("last year's report is not in the list", url("AAPL@2025-FY"))
        assertEquals("a fourth quarter comes out of the yearly report", "https://www.sec.gov/k", url("AAPL@2026-Q4"))
        assertEquals("https://www.sec.gov/q3", url("AAPL@2026-Q3"))
        val fourth = compareNamesSource(columns("AAPL@2026-Q4").single(), NameMetric.Revenue, null)
        assertEquals(ResearchCopy.FORM_ANNUAL to ResearchCopy.DERIVE_FOURTH_QUARTER, fourth.form to fourth.derivation)
        val third = compareNamesSource(columns("AAPL@2026-Q3").single(), NameMetric.Growth, null)
        assertEquals(ResearchCopy.FORM_QUARTERLY to ResearchCopy.DERIVE_GROWTH_QUARTER, third.form to third.derivation)
    }

    @Test
    fun theChartHasOneLinePerCompanyByYearOrByQuarter() {
        val keys = arrayOf("AAPL", "AAPL@2025-FY", "MSFT")
        val years = metricSeries(state(*keys), columns(*keys))
        assertEquals(listOf("Apple", "Microsoft"), years.series.map { it.name })
        assertEquals("each company its own colour", listOf(0, 1), years.series.map { it.colorIndex })
        assertEquals(listOf("2023", "2024", "2025", "2026"), years.labels)
        val quarters = metricSeries(state("AAPL@Q", "MSFT@Q"), columns("AAPL@Q", "MSFT@Q"), NameMetric.Operating)
        assertEquals("Apple's first quarter is Microsoft's second", "Oct to Dec 2024", quarters.labels.first())
        val behind = state("AAPL", "MSFT").copy(companies = mapOf("AAPL" to apple, "MSFT" to microsoft.copy(history = microsoft.history.dropLast(1))))
        val cols = compareNameColumns(behind, emptyMap())
        assertEquals("2025", chartEndsEarly(metricSeries(behind, cols), cols))
        assertNull(chartEndsEarly(metricSeries(state("AAPL", "MSFT"), columns("AAPL", "MSFT")), columns("AAPL", "MSFT")))
        assertEquals("the months both have numbers for", 7, quarters.periods.size)
        val sales = metricSeries(state("AAPL@Q", "MSFT@Q"), columns("AAPL@Q", "MSFT@Q"))
        assertEquals("a first quarter against a fourth is no growth", "Sales over the quarters", chartTitle(sales))
        val alone = metricSeries(state("AAPL", "AAPL@2025-FY"), columns("AAPL", "AAPL@2025-FY"))
        assertTrue(alone.drawable)
        assertEquals("Sales over the years", chartTitle(alone))
    }

    @Test
    fun theButtonCountsWhatIsCompared() {
        assertEquals("Compare 3 companies", ResearchSetupCopy.compare(3))
        assertEquals("Compare 2 years", ResearchSetupCopy.compare(2, companies = 1))
        assertEquals("Compare 3 quarters", ResearchSetupCopy.compare(3, companies = 2, quarterly = true))
    }

    @Test
    fun whatChangedTakesTwoQuartersWithTheirOwnNumbers() {
        fun report(period: String) = DeepDiveReportView(
            reportId = period, ticker = "AAPL", generatedAt = "2026-12-01T08:00:00Z", signalValue = null, confidenceLabel = null,
            confidenceScore = null, sections = emptyList(),
            financialAnalysis = FinancialAnalysisView(annualHistory = apple.history, quarterlyHistory = apple.quarterHistory),
            factPack = com.thesis.mobile.model.ReportFactPackView(
                com.thesis.mobile.model.FactPackFilingView("10-Q", period, null, null, null), apple.history, apple.quarterHistory,
            ),
        )
        val ready = compareReportsModel(report("2026-Q2"), report("2026-Q1"), fmt, zone) as ReportPair.Ready
        assertEquals(listOf("Q1 2026", "Q2 2026"), ready.model.table.columns.map { it.period })
        assertFalse("two different quarters", ready.model.basis.contains("same quarter"))
        assertEquals(Fmt.money(150e9 + 1), ready.model.table.rows.first { it.label == ResearchCopy.ROW_REVENUE }.values.first())
        assertTrue((compareReportsModel(report("2026-Q2"), report("2025-Q2"), fmt, zone) as ReportPair.Ready).model.basis.contains("same quarter"))
        assertEquals(ReportPair.NotLikeForLike, compareReportsModel(report("2026-Q2"), report("2025-FY"), fmt, zone))
    }
}
