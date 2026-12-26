package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompanyFilingView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.ReportSummaryView
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.Missing
import java.time.Clock
import java.time.ZoneId
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Compare names set up by the person: chosen rows, five companies, and companies without a Deep Dive. */
class CompareCustomTest {
    private val zone: ZoneId = ZoneId.of("UTC")
    private val fmt = Fmt(Clock.fixed(ZonedDateTime.of(2026, 12, 25, 9, 0, 0, 0, zone).toInstant(), zone), zone, is24h = true)

    private fun fy(year: Int, revenue: Double, net: Double = revenue * 0.2, fcf: Double? = revenue * 0.1, debt: Double? = 5e9) =
        FinancialHistoryRowView(
            period = "$year-FY", periodType = "annual", fiscalYear = year, revenue = revenue, grossMargin = 40.0,
            operatingMargin = 25.0, netIncome = net, freeCashFlow = fcf, debtTotal = debt, cashAndEquivalents = 8e9,
            sharesOutstanding = 1e9,
        )

    private fun report(ticker: String, revenue: Double) = ReportSummaryView(
        reportId = "r-$ticker", ticker = ticker, companyName = ticker, generatedAt = "2026-12-01T08:00:00Z", filingPeriod = "2025-FY",
        verdict = null, changeSummary = null, annualHistory = listOf(fy(2024, revenue / 1.1), fy(2025, revenue)),
    )

    private fun filings(ticker: String, rows: List<FinancialHistoryRowView>, currency: String = "USD") = CompanyFactsView(
        ticker = ticker, companyName = "$ticker Inc.", keyNumbers = null,
        filings = listOf(
            CompanyFilingView("q", "10-Q", "Quarterly report", "2026-11-01T12:00:00Z", "https://www.sec.gov/q"),
            CompanyFilingView("k", "10-K", "Annual report", "2026-02-01T12:00:00Z", "https://www.sec.gov/k"),
        ),
        secUnavailable = false, history = rows, historyCurrency = currency,
    )

    private val state = CompareNamesState(
        tickers = listOf("AAPL", "LLY", "ORCL"),
        summaries = mapOf("AAPL" to report("AAPL", 400e9), "LLY" to null, "ORCL" to null),
        companies = mapOf(
            "AAPL" to filings("AAPL", listOf(fy(2024, 400e9 / 1.1), fy(2025, 400e9))),
            "LLY" to filings("LLY", listOf(fy(2024, 45e9), fy(2025, 60e9, fcf = null, debt = null))),
            "ORCL" to filings("ORCL", emptyList()),
        ),
        isLoading = false,
    )

    @Test
    fun theTitleAndTheSortSpeakOnlyOfRowsThePersonChose() {
        val cols = compareNameColumns(state, emptyMap())
        assertEquals(NameMetric.Operating, headlineMetric(cols))
        val money = listOf(NameMetric.Revenue, NameMetric.Debt)
        assertEquals("AAPL has the most sales of the two with this number", compareNamesHeadline(cols, money))
        assertEquals(NameMetric.Revenue, sortMetricFor(cols, money))
        // Neither of the two title rows is shown: the title names the companies, and a header tap sorts by a shown row.
        val own = listOf(NameMetric.Debt, NameMetric.NetIncome)
        assertNull(compareNamesHeadline(cols, own))
        // Only one of the companies has a debt figure, so that row ranks nobody.
        assertEquals(NameMetric.NetIncome, sortMetricFor(cols, own))
        // Revenue in two currencies ranks nobody.
        val abroad = cols.map { if (it.ticker == "LLY") it.copy(currency = "EUR") else it }
        assertNull(compareNamesHeadline(abroad, money))
        assertTrue("nor can it sort them", sortOptions(abroad, money).isEmpty())
    }

    @Test
    fun aCompanyWithoutADeepDiveIsComparedOnWhatItGaveTheSec() {
        val lly = compareNameColumns(state, emptyMap()).first { it.ticker == "LLY" }
        assertFalse(lly.hasReport)
        assertEquals("LLY Inc.", lly.company)
        assertEquals("$60.0B", cellText(lly, NameMetric.Revenue))
        assertEquals("+33.3%", cellText(lly, NameMetric.Growth))
        // Not reported stays a gap; it is never read as zero.
        assertEquals(Fmt.missing(Missing.NotDisclosed), cellText(lly, NameMetric.FcfAmount))
        assertEquals(Fmt.missing(Missing.NotDisclosed), cellText(lly, NameMetric.NetCash))
        assertEquals("the 10-K, not the newer 10-Q", "https://www.sec.gov/k", lly.filingUrl)
    }

    @Test
    fun aCompanyTheSecHasNoYearsForSaysSoInsteadOfAskingForAReport() {
        val table = compareNamesTable(compareNameColumns(state, emptyMap()))
        val orcl = table.columns.first { it.period.orEmpty().startsWith("ORCL") }
        assertEquals("ORCL\n${Fmt.NOT_DISCLOSED}", orcl.period)
        val column = compareNameColumns(state, emptyMap()).first { it.ticker == "ORCL" }
        assertEquals("its reports were read and hold no yearly sales", Fmt.NOT_DISCLOSED, cellText(column, NameMetric.Revenue))
        assertEquals("only a Deep Dive checks this", Fmt.NOT_COMPUTED, cellText(column, NameMetric.Discipline))
    }

    @Test
    fun everyColumnIsCountedFromTheSecAndOnlyWithoutAnyOfThoseFromTheDeepDives() {
        val both = state.copy(companies = state.companies + ("AAPL" to filings("AAPL", listOf(fy(2025, 1e9)))))
        assertEquals("$1.00B", cellText(compareNameColumns(both, emptyMap()).first(), NameMetric.Revenue))
        // One company that did not load is never filled from its Deep Dive beside the others' own numbers.
        val one = state.copy(companies = state.companies - "AAPL", errors = mapOf("AAPL" to "x"))
        assertTrue(compareNameColumns(one, emptyMap()).first { it.ticker == "AAPL" }.loadFailed)
        val offline = state.copy(companies = emptyMap(), errors = mapOf("LLY" to "x", "ORCL" to "x"))
        val aapl = compareNameColumns(offline, emptyMap()).first()
        assertEquals("$400B", cellText(aapl, NameMetric.Revenue))
        assertEquals("r-AAPL", aapl.reportId)
    }

    @Test
    fun onlyTheChosenRowsAreShownInTableOrder() {
        val rows = NameMetric.of(listOf("Debt", "NetIncome", "Revenue"))
        assertEquals(listOf(NameMetric.Revenue, NameMetric.NetIncome, NameMetric.Debt), rows)
        val columns = compareNameColumns(state, emptyMap())
        val table = compareNamesTable(columns, rows)
        assertEquals(rows.map(::metricLabel), table.rows.map { it.label })
        assertEquals(rows.size + 1, compareNamesTsv(columns, fmt, zone, rows).lines().count { line -> rows.any { line.startsWith(metricLabel(it)) } } + 1)
    }

    @Test
    fun aStoredChoiceThisVersionCannotReadFallsBackToTheUsualRows() {
        assertEquals(NameMetric.Usual, NameMetric.of(null))
        assertEquals(NameMetric.Usual, NameMetric.of(emptyList()))
        assertEquals(NameMetric.Usual, NameMetric.of(listOf("SomethingNew")))
    }

    @Test
    fun fiveCompaniesFit() {
        assertEquals(5, CompareTableModel.MAX_COLUMNS)
        val five = listOf("AAPL", "MSFT", "LLY", "ORCL", "KO")
        val all = CompareNamesState(five, five.associateWith { report(it, 50e9) }, isLoading = false)
        assertEquals(five, compareNameColumns(all, emptyMap()).map { it.ticker })
        assertTrue(leftOutNames(all).isEmpty())
        assertEquals(listOf("XOM"), leftOutNames(all.copy(tickers = five + "XOM")))
    }

    @Test
    fun amountsInDifferentCurrenciesHaveNoMedianAndKeepTheirOwnSign() {
        val mixed = state.copy(
            tickers = listOf("AAPL", "SAP"),
            companies = state.companies + ("SAP" to filings("SAP", listOf(fy(2024, 34e9), fy(2025, 37e9)), currency = "EUR")),
        )
        val columns = compareNameColumns(mixed, emptyMap())
        assertNull(commonCurrency(columns))
        assertEquals("€37.0B", cellText(columns[1], NameMetric.Revenue))
        val table = compareNamesTable(columns)
        val revenue = table.rows.first { it.label == ResearchCopy.ROW_REVENUE }
        assertEquals(Fmt.missing(Missing.NotMeaningful), revenue.delta)
        // A percentage compares across currencies.
        assertEquals("40.0%", table.rows.first { it.label == ResearchCopy.ROW_GROSS }.delta)
        assertEquals("USD", commonCurrency(compareNameColumns(state, emptyMap())))
    }
}
