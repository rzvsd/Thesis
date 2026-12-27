package com.thesis.mobile.offline

import com.thesis.mobile.model.ReportHistoryItem
import org.json.JSONArray
import org.json.JSONObject

/** The last lists of companies and Deep Dives as text, so both open without a connection. */
object SavedLists {
    fun encodeCompanies(tickers: List<String>): String = JSONArray(tickers).toString()

    fun decodeCompanies(raw: String?): List<String> = runCatching {
        val rows = JSONArray(raw)
        (0 until rows.length()).map(rows::getString)
    }.getOrDefault(emptyList())

    fun encodeReports(reports: List<ReportHistoryItem>): String = JSONArray(
        reports.map {
            JSONObject().put("report_id", it.reportId).put("job_id", it.jobId).put("type", it.type).putOpt("ticker", it.ticker)
                .put("created_at", it.createdAt).putOpt("filing_period", it.filingPeriod).put("is_current", it.isCurrent)
        }
    ).toString()

    fun decodeReports(raw: String?): List<ReportHistoryItem> = runCatching {
        val rows = JSONArray(raw)
        (0 until rows.length()).map { rows.getJSONObject(it) }.map { row ->
            fun text(key: String) = if (row.isNull(key)) null else row.getString(key)
            ReportHistoryItem(
                reportId = row.getString("report_id"),
                jobId = row.getString("job_id"),
                type = row.getString("type"),
                ticker = text("ticker"),
                createdAt = row.getString("created_at"),
                filingPeriod = text("filing_period"),
                isCurrent = row.getBoolean("is_current")
            )
        }
    }.getOrDefault(emptyList())
}
