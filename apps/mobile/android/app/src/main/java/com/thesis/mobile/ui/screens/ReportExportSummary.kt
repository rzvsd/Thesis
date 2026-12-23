package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.ui.copy.ReportCopy
import com.thesis.mobile.ui.format.Fmt

// The text the share card and the PDFs lead with (ReportExport.kt). Kept apart from the drawing code, which needs
// android.graphics, so the JVM tests cover it.

/** The report's own written summary: its thesis, else its first chapter; null when it has neither. */
internal fun writtenSummary(report: DeepDiveReportView): String? =
    report.thesisStatement?.takeIf { it.isNotBlank() }
        ?: report.sections.firstOrNull { it.body.isNotBlank() }?.body

/**
 * The summary the share card and the PDFs lead with: the written thesis, else (fact-pack reports, which keep no
 * written blocks) the latest year's figures, else [ReportCopy.EXPORT_NO_SUMMARY].
 */
internal fun exportSummary(report: DeepDiveReportView): String =
    writtenSummary(report) ?: factPackSummaryLine(report) ?: ReportCopy.EXPORT_NO_SUMMARY

/** "FY2026 · revenue $479B · operating margin 33.0% · FCF $136B" from the fact pack's latest annual row. */
internal fun factPackSummaryLine(report: DeepDiveReportView): String? {
    val pack = report.factPack ?: return null
    val filedYear = pack.latestFiling?.fiscalYear
    val row = pack.annual.lastOrNull { it.fiscalYear == filedYear } ?: pack.annual.maxByOrNull { it.fiscalYear }
    return row?.let(::figuresOf)
}

/** Every fact-pack year as a figures line, newest first; empty for other reports. */
internal fun factPackYearLines(report: DeepDiveReportView): List<String> =
    report.factPack?.annual.orEmpty().sortedByDescending { it.fiscalYear }.mapNotNull(::figuresOf)

private fun figuresOf(row: FinancialHistoryRowView): String? {
    val revenue = row.revenue?.let { Fmt.money(it) }
    val margin = row.operatingMargin?.let { Fmt.pct(it) }
    val fcf = row.freeCashFlow?.let { Fmt.money(it) }
    if (revenue == null && margin == null && fcf == null) return null
    return ReportCopy.figuresLine("FY${row.fiscalYear}", revenue, margin, fcf)
}
