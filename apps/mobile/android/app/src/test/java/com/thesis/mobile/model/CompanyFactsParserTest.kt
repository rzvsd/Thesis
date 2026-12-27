package com.thesis.mobile.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanyFactsParserTest {

    private val answer = """
        {"data":{"ticker":"msft","company_name":"MICROSOFT CORP","exchange":"Nasdaq","sec_unavailable":false,
        "updated_at":"2026-12-22T09:00:00Z","source":"SEC EDGAR",
        "key_numbers":{"currency":"USD","years":[
          {"fiscal_year":2026,"period_end":"2026-06-30","revenue":300,"net_income":100,"operating_income":null,
           "operating_cash_flow":120,"free_cash_flow":70,"cash":30,"total_assets":600,"equity":400,"eps_diluted":13.5},
          {"fiscal_year":2025,"period_end":"2025-06-30","revenue":250,"net_income":90}],
          "quarter":{"period_end":"2026-09-30","revenue":80,"revenue_year_ago":70,"net_income":null,"net_income_year_ago":null}},
        "filings":[
          {"accession":"0000789019-26-000001","form":"10-Q","title":"Quarterly report (10-Q)","accepted_at":"2026-10-29T20:05:00.000Z","period_end":"2026-09-30","url":"https://www.sec.gov/Archives/edgar/data/789019/a.htm"},
          {"accession":"x","form":"8-K","title":"Elsewhere","accepted_at":"2026-10-29T20:05:00.000Z","url":"https://example.com/a.htm"}]}}
    """

    @Test
    fun `reads the figures oldest year first and keeps a missing one missing`() {
        val facts = CompanyFactsParser.parse(JSONObject(answer))!!
        assertEquals("MSFT", facts.ticker)
        assertEquals("MICROSOFT CORP", facts.companyName)
        val numbers = facts.keyNumbers!!
        assertEquals(listOf(2025, 2026), numbers.years.map { it.fiscalYear })
        assertEquals(300.0, numbers.years.last().revenue!!, 0.0)
        assertNull(numbers.years.last().operatingIncome)
        assertNull(numbers.years.first().cash)
        assertNull(numbers.quarter!!.netIncome)
    }

    @Test
    fun `only filings on the SEC site are kept`() {
        assertEquals(listOf("10-Q"), CompanyFactsParser.parse(JSONObject(answer))!!.filings.map { it.form })
    }

    @Test
    fun `a company with nothing yet reads as empty, not as zero`() {
        val facts = CompanyFactsParser.parse(
            JSONObject("""{"data":{"ticker":"ABC","company_name":null,"key_numbers":null,"filings":[],"sec_unavailable":true}}"""),
        )!!
        assertNull(facts.companyName)
        assertNull(facts.keyNumbers)
        assertTrue(facts.secUnavailable)
        assertNull(CompanyFactsParser.parse(JSONObject("{}")))
    }

    @Test
    fun `company notes are keyed by company, apart from report ids`() {
        val notes = CompanyFactsParser.parseNotes(
            JSONObject("""{"data":[{"ticker":"JPM","content":"Watch deposits","updated_at":"2026-12-20T10:00:00Z"}]}"""),
        )
        assertEquals(listOf("company:JPM"), notes.map { it.reportId })
        assertEquals("JPM", companyNoteTicker(notes.single().reportId))
        assertNull(companyNoteTicker("rep-1"))
        assertFalse(isCompanyNoteKey("rep-1"))
        val none = CompanyFactsParser.parseNote(JSONObject("""{"data":{"ticker":"JPM","content":"","updated_at":null}}"""))!!
        assertEquals("", none.text)
        assertNull(none.updatedAt)
    }

    @Test
    fun `reads the yearly history in the shape of a report's rows`() {
        val facts = CompanyFactsParser.parse(
            JSONObject(
                """{"data":{"ticker":"LLY","history":{"currency":"USD","years":[
                {"fiscal_year":2025,"period_end":"2025-12-31","revenue":65,"gross_margin":82.5,"operating_margin":null,
                 "net_income":20,"free_cash_flow":null,"cash":3,"debt":40,"shares":0.9,"eps":22.1},
                {"fiscal_year":2024,"revenue":45},{"fiscal_year":0}]}}}""",
            ),
        )!!
        assertEquals(listOf(2024, 2025), facts.history.map { it.fiscalYear })
        assertEquals("USD", facts.historyCurrency)
        with(facts.history.last()) {
            assertEquals(82.5, grossMargin!!, 0.0)
            assertNull(operatingMargin)
            assertNull(freeCashFlow)
            assertEquals(40.0, debtTotal!!, 0.0)
        }
        assertTrue(CompanyFactsParser.parse(JSONObject(answer))!!.history.isEmpty())
    }

    @Test
    fun `reads single quarters oldest first and leaves out what is no quarter`() {
        val facts = CompanyFactsParser.parse(
            JSONObject(
                """{"data":{"ticker":"AAPL","history":{"currency":"USD","years":[
                {"fiscal_year":2025,"period_end":"2025-09-27","filed":"2025-10-31","revenue":416}]},
                "quarter_history":{"currency":"USD","quarters":[
                {"period":"2026-Q1","fiscal_year":2026,"fiscal_quarter":1,"period_start":"2025-09-28","period_end":"2025-12-27",
                 "filed":"2026-01-30","recounted_since":1,"revenue":143,"gross_margin":48.2,"free_cash_flow":null,"cash":45,"debt":90,"shares":14.7},
                {"period":"2025-Q4","fiscal_year":2025,"fiscal_quarter":4,"revenue":102},
                {"period":"2025-FY","fiscal_year":2025,"fiscal_quarter":null,"revenue":416}]}}}""",
            ),
        )!!
        assertEquals(listOf("2025-Q4", "2026-Q1"), facts.quarterHistory.map { it.period })
        assertEquals("USD", facts.quarterHistoryCurrency)
        with(facts.quarterHistory.last()) {
            assertEquals("quarterly", periodType)
            assertEquals(1, fiscalQuarter)
            assertEquals(48.2, grossMargin!!, 0.0)
            assertNull(freeCashFlow)
            assertEquals(1, recountedSince)
            assertEquals(listOf("2025-09-28", "2025-12-27", "2026-01-30"), listOf(periodStart, periodEnd, filed))
        }
        assertEquals("missing is the newest way", 0, facts.quarterHistory.first().recountedSince)
        with(facts.history.single()) {
            assertNull(fiscalQuarter)
            assertEquals("2025-09-27", periodEnd)
            assertEquals("2025-10-31", filed)
        }
        // An older server sends none.
        assertTrue(CompanyFactsParser.parse(JSONObject(answer))!!.quarterHistory.isEmpty())
    }
}
