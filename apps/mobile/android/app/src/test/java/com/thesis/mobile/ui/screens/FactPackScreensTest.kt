package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.FactPackFilingView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.ReportFactPackView
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ReportViewMapper
import com.thesis.mobile.model.TrustMetadataView
import com.thesis.mobile.ui.copy.DeepDiveCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.ReportCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.screens.report.ReportQuote
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Phone test 2026-12-02: the classic view, the note tag, the Names row and the evidence count read one report the way
 * its page does (D-01, D-06, D-10, N-02, T-03). Figures are made up for the test.
 */
class FactPackScreensTest {
    private val now = Instant.parse("2026-12-02T18:00:00Z")
    private val fmt = Fmt(Clock.fixed(now, ZoneOffset.UTC), ZoneOffset.UTC, is24h = true)

    private val pack = ReportFactPackView(
        latestFiling = FactPackFilingView("10-K", "2026-FY", 2026, "2026-10-30", "2026-09-26"),
        annual = listOf(
            FinancialHistoryRowView("2025-FY", "annual", 2025, revenue = 400e9, operatingMargin = 30.0, freeCashFlow = 100e9),
            FinancialHistoryRowView("2026-FY", "annual", 2026, revenue = 478.8e9, operatingMargin = 33.0, freeCashFlow = 136.1e9),
        ),
    )

    private val report = ReportViewMapper.withFactPack(
        DeepDiveReportView(
            reportId = "rep-fy26",
            ticker = "AAPL",
            schemaVersion = "2.1",
            signalValue = null,
            confidenceLabel = null,
            confidenceScore = null,
            sections = emptyList(),
        ),
        pack,
    )

    @Test
    fun theClassicHeroNamesTheReportsFilingAndFigures() {
        assertEquals("Deep Dive · from the yearly report (10-K) for fiscal 2026", heroEyebrow(report))
        val kpis = heroKpis(report, classicPlan(report, null, withDesk = true).fiveYear)
        assertTrue(kpis.toString(), kpis.first().label.endsWith("FY2026"))
        assertEquals("$479B", kpis.first().value)
    }

    @Test
    fun aNoteFromTheReportIsTaggedWithItsFiling() {
        assertEquals("AAPL 10-K FY2026", ReportQuote.sourceLabel(report))
    }

    @Test
    fun oneEvidenceCountForTheHeroTheChapterAndTheScorecard() {
        val structured = DeepDiveFixtures.structured.copy(trustMetadata = TrustMetadataView(freshnessState = "fresh", evidenceCount = 14))
        val perSection = structured.sections.sumOf { it.evidence.size }
        assertEquals(perSection, evidenceTotal(structured))
        assertTrue(heroBadges(structured, sample = false).any { it.text == DeepDiveCopy.evidenceBadge(perSection) })
        val trust = com.thesis.mobile.model.TrustScorecardPanelView(title = "Checks", evidenceCount = 2)
        assertEquals(DeepDiveCopy.sourcesCount(perSection), trustScorecardRows(trust, evidenceTotal(structured)).last().value)
        assertNull(evidenceTotal(report))
    }

    @Test
    fun aNameWithAReportButNoReadingSaysSo() {
        val history = listOf(
            ReportHistoryItem("old", "j1", "deep_dive", "AAPL", "2026-11-24T10:12:41Z"),
            ReportHistoryItem("new", "j2", "deep_dive", "aapl", "2026-11-24T17:55:12Z"),
            ReportHistoryItem("pulse", "j3", "pulse", null, "2026-11-30T00:00:00Z"),
        )
        val reports = latestBoardReports(history, mapOf("new" to "2026-FY"))
        assertEquals(setOf("AAPL"), reports.keys)
        assertEquals("new", reports.getValue("AAPL").reportId)
        val rows = buildBoardRows(BoardInputs(watchlist = listOf("AAPL", "MSFT"), snapshots = emptyList(), reports = reports), fmt, now)
        val aapl = rows.first { it.ticker == "AAPL" }
        assertEquals(NamesCopy.NOT_SCORED, aapl.stateWord)
        assertEquals("Not scored yet · Deep Dive · FY2026", aapl.line2)
        assertEquals("new", aapl.reportId)
        assertTrue(aapl.figureCaption.toString(), aapl.figureCaption?.startsWith(NamesCopy.REPORT) == true)
        val msft = rows.first { it.ticker == "MSFT" }
        assertEquals(NamesCopy.NO_REPORT, msft.line2)
        assertNull(msft.reportId)
    }

    @Test
    fun theShareCardOfAFactPackReportLeadsWithItsFigures() {
        val summary = exportSummary(report)
        assertTrue(summary, summary != ReportCopy.EXPORT_NO_SUMMARY)
        assertEquals("FY2026 · sales \$479B · operating margin 33.0% · free cash flow \$136B", summary)
        assertEquals(
            listOf(
                "FY2026 · sales \$479B · operating margin 33.0% · free cash flow \$136B",
                "FY2025 · sales \$400B · operating margin 30.0% · free cash flow \$100B",
            ),
            factPackYearLines(report),
        )
    }
}
