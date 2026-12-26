package com.thesis.mobile.model

import com.thesis.mobile.offline.OfflineJsonCodec
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Phone test 2026-12-02 (D-01, D-03, D-06, D-09, D-10, T-04): a report with a fact pack is read the way its page reads
 * it. The legacy blocks next to the fact pack (here: another period, other figures, a "prior thesis" that does not
 * exist) never reach a screen. Figures below are made up for the test.
 */
class FactPackReportTest {
    private val payload = """
        {
          "report_id": "rep-fy26",
          "schema_version": "2.1",
          "type": "deep_dive",
          "ticker": "AAPL",
          "generated_at": "2026-11-24T17:55:12Z",
          "issuer": { "name": "Apple Inc.", "exchange": "NASDAQ" },
          "story_header": {
            "headline": "AAPL: AAPL thesis: legacy headline",
            "thesis_summary": "Legacy summary.",
            "why_now": "Legacy why now.",
            "reader_takeaway": "Legacy takeaway.",
            "stance_label": "positive"
          },
          "change_summary": {
            "previous_view": "Compared with the prior thesis from 2026-01-15.",
            "current_view": "Legacy current view.",
            "top_changes": []
          },
          "trust_metadata": {
            "freshness_state": "fresh",
            "evidence_count": 14,
            "thesis_drift": { "status": "available", "summary": "Compared with the prior thesis from 2026-01-15.", "comparable_report_id": "AAPL-prior-thesis" }
          },
          "valuation": { "fair_value_low": 200.0, "fair_value_high": 258.88 },
          "filing_intelligence": {
            "prompt_version": "v1",
            "generation_mode": "deterministic_fixture",
            "latest_filing": { "form": "10-Q", "period": "2025-Q4", "fiscal_year": 2025 }
          },
          "financial_analysis": {
            "annual_history": [
              { "period": "2025-FY", "period_type": "annual", "fiscal_year": 2025, "revenue": 265000000000, "operating_margin": 44.0 }
            ]
          },
          "sections": [
            { "section_id": "growth", "title": "Growth", "body": "Cloud is the clearest growth lens.", "status": "complete", "evidence": [] }
          ],
          "fact_pack": {
            "version": 1,
            "source": "sec_companyfacts",
            "ticker": "AAPL",
            "latest_filing": {
              "form": "10-K", "filing_date": "2026-10-30", "period_end": "2026-09-26", "accession": "x",
              "fiscal_year": 2026, "fiscal_period": "FY", "period_label": "2026-FY"
            },
            "annual": [
              { "fiscal_year": 2025, "period_end": "2025-09-27", "revenue": 400000000000, "operating_income": 120000000000,
                "operating_cash_flow": 110000000000, "capex": 10000000000, "net_income": 100000000000 },
              { "fiscal_year": 2026, "period_end": "2026-09-26", "revenue": 478800000000, "gross_profit": 220000000000,
                "operating_income": 158004000000, "free_cash_flow": 136100000000, "net_income": 120000000000, "cash": 30000000000,
                "short_term_investments": 50000000000, "debt_total": 100000000000 }
            ],
            "filings": [],
            "price_at_filing": null,
            "missing": [],
            "sources": [ { "name": "SEC", "url": "https://www.sec.gov/" } ]
          }
        }
    """.trimIndent()

    private val report = ReportViewMapper.mapAnalysisReport(JSONObject(payload))

    @Test
    fun theFactPackGivesThePeriodFilingAndFigures() {
        val pack = report.factPack!!
        assertEquals("10-K", pack.latestFiling?.form)
        assertEquals("2026-FY", report.latestFilingPeriod())
        assertEquals("10-K", report.filingForm())
        assertEquals("2026-FY", report.filingPeriod())
        val rows = report.financialAnalysis!!.annualHistory
        assertEquals(listOf(2025, 2026), rows.map { it.fiscalYear })
        val fy26 = rows.last()
        assertEquals("2026-FY", fy26.period)
        assertEquals(478.8e9, fy26.revenue!!, 1.0)
        assertEquals(33.0, fy26.operatingMargin!!, 0.001)
        assertEquals(136.1e9, fy26.freeCashFlow!!, 1.0)
        // Free cash flow from operating cash flow less capex when the pack has no figure of its own.
        assertEquals(100e9, rows.first().freeCashFlow!!, 1.0)
        // Cash as the page counts it: cash plus marketable securities, so net debt is 100 - 80 = 20 (R-1).
        assertEquals(80e9, fy26.cashAndEquivalents!!, 1.0)
        assertEquals(100e9, fy26.debtTotal!!, 1.0)
    }

    @Test
    fun theLegacyBlocksNextToAFactPackNeverReachAScreen() {
        assertNull(report.filingRead)
        assertNull(report.valuation)
        assertNull(report.changeSummary)
        assertNull(report.storyHeader)
        assertNull(report.trustMetadata)
        assertTrue(report.sections.isEmpty())
        assertEquals("Apple Inc.", report.issuer?.name)
        assertEquals("rep-fy26", report.reportId)
    }

    @Test
    fun theSummaryNameAndResearchReadSaysTheReportsPeriod() {
        val summary = report.toReportSummary()
        assertEquals("2026-FY", summary.filingPeriod)
        assertEquals(478.8e9, summary.annualHistory.last().revenue!!, 1.0)
        assertNull(summary.changeSummary)
    }

    @Test
    fun aReportWithoutAFactPackIsReadAsBefore() {
        val legacy = ReportViewMapper.mapAnalysisReport(JSONObject(payload).apply { remove("fact_pack") })
        assertNull(legacy.factPack)
        assertEquals("2025-FY", legacy.latestFilingPeriod())
        assertNotNull(legacy.changeSummary)
    }

    @Test
    fun theOfflineCopyKeepsTheFactPack() {
        val decoded = OfflineJsonCodec.decodeDeepDiveReport(OfflineJsonCodec.encodeDeepDiveReport(report))!!
        assertEquals("2026-FY", decoded.latestFilingPeriod())
        assertEquals("10-K", decoded.filingForm())
        val fy26 = decoded.financialAnalysis!!.annualHistory.last()
        assertEquals(478.8e9, fy26.revenue!!, 1.0)
        assertEquals(33.0, fy26.operatingMargin!!, 0.001)
        // The cached copy keeps the same cash, not cash plus securities twice.
        assertEquals(80e9, fy26.cashAndEquivalents!!, 1.0)
        assertNull(decoded.valuation)
    }

    @Test
    fun theQuartersOfTheFactPackAreReadAndKeptWithTheirMonths() {
        val quarters = """[{"label":"2026-Q3","fiscal_year":2026,"fiscal_quarter":3,"period_start":"2026-03-29","period_end":"2026-06-27",
            "filed":"2026-07-31","revenue":109417000000,"operating_income":33000000000,"cash":30000000000,"short_term_investments":20000000000}]"""
        val json = JSONObject(payload).apply { getJSONObject("fact_pack").put("quarters", org.json.JSONArray(quarters)) }
        val read = ReportViewMapper.mapAnalysisReport(json)
        val cached = OfflineJsonCodec.decodeDeepDiveReport(OfflineJsonCodec.encodeDeepDiveReport(read))!!
        for (report in listOf(read, cached)) {
            val row = report.financialAnalysis!!.quarterlyHistory.single()
            assertEquals("2026-Q3" to 3, row.period to row.fiscalQuarter)
            assertEquals(109.417e9, row.revenue!!, 1.0)
            assertEquals(30.16, row.operatingMargin!!, 0.01)
            assertEquals(50e9, row.cashAndEquivalents!!, 1.0)
            assertEquals(listOf("2026-03-29", "2026-06-27", "2026-07-31"), listOf(row.periodStart, row.periodEnd, row.filed))
            assertEquals("2026-09-26", report.financialAnalysis!!.annualHistory.last().periodEnd)
        }
        val summary = OfflineJsonCodec.decodeReportSummary(OfflineJsonCodec.encodeReportSummary(read.toReportSummary()))!!
        assertEquals("2026-09-26", summary.annualHistory.last().periodEnd)
    }

    @Test
    fun howOftenSalesWereCountedAnewAndWhatWasLeftOutAreReadAndKept() {
        val quarters = """[
            {"label":"2025-Q3","fiscal_year":2025,"fiscal_quarter":3,"revenue":4929000000,"recounted_since":0},
            {"label":"2026-Q2","fiscal_year":2026,"fiscal_quarter":2,"revenue":9719000000,"recounted_since":1,"cash":8751000000,
             "left_out":["short_term_investments","operating_income"]}]"""
        val json = JSONObject(payload).apply {
            getJSONObject("fact_pack").put("quarters", org.json.JSONArray(quarters)).getJSONArray("annual").getJSONObject(0).put("recounted_since", 1)
        }
        val read = ReportViewMapper.mapAnalysisReport(json)
        val cached = OfflineJsonCodec.decodeDeepDiveReport(OfflineJsonCodec.encodeDeepDiveReport(read))!!
        for (report in listOf(read, cached)) {
            val (third, second) = report.financialAnalysis!!.quarterlyHistory
            assertEquals(listOf(0, 1), listOf(third, second).map { it.recountedSince })
            assertEquals(listOf(1, 0), report.financialAnalysis!!.annualHistory.map { it.recountedSince })
            assertEquals(listOf("operating_income", "short_term_investments"), second.leftOut)
            assertNull("the cash alone is not what the company has", second.cashAndEquivalents)
            assertNull(second.operatingMargin)
            assertTrue(third.leftOut.isEmpty())
        }
        val summary = OfflineJsonCodec.decodeReportSummary(OfflineJsonCodec.encodeReportSummary(read.toReportSummary()))!!
        assertEquals(listOf(1, 0), summary.annualHistory.map { it.recountedSince })
    }

    @Test
    fun aFigureTheNumberCheckFoundWrongIsAGap() {
        val check = """{"figures":[
            {"period":"2026-FY","field":"short_term_investments","status":"missing"},
            {"period":"2026-FY","field":"net_income","status":"different"},
            {"period":"2026-FY","field":"revenue","status":"same"},
            {"period":"2026-FY","field":"debt_total","status":"not_found"},
            {"period":"2025-FY","field":"free_cash_flow","status":"different"}]}"""
        val json = JSONObject(payload).apply { getJSONObject("fact_pack").put("check", JSONObject(check)) }
        val (fy25, fy26) = ReportViewMapper.mapAnalysisReport(json).financialAnalysis!!.annualHistory
        assertNull("\$30B of cash without the investments is no cash figure", fy26.cashAndEquivalents)
        assertNull(fy26.netIncome)
        assertEquals(478.8e9, fy26.revenue!!, 1.0)
        assertEquals("not found is not wrong", 100e9, fy26.debtTotal!!, 1.0)
        assertNull("nor is it counted again from its parts", fy25.freeCashFlow)
        assertEquals(listOf("free_cash_flow"), fy25.leftOut)
    }

    @Test
    fun cachesWrittenBeforeTheFactPackWasKeptAreReadAgain() {
        // A 2.1 report cached by the old codec (no version, no fact pack): its legacy blocks must not be shown.
        val old = JSONObject(payload).apply { remove("fact_pack") }.toString()
        assertNull(OfflineJsonCodec.decodeDeepDiveReport(old))
        // A 2.0 report never had a fact pack: its old cache entry is still good.
        val older = JSONObject(payload).apply {
            remove("fact_pack")
            put("schema_version", "2.0")
        }.toString()
        assertNotNull(OfflineJsonCodec.decodeDeepDiveReport(older))
        // A summary cached before summaries read the fact pack ("2025-FY") is read again.
        val summary = JSONObject(OfflineJsonCodec.encodeReportSummary(report.toReportSummary())).apply {
            remove("app_cache_version")
            put("filing_period", "2025-FY")
        }.toString()
        assertNull(OfflineJsonCodec.decodeReportSummary(summary))
    }
}
