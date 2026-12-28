package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

/** Whether a change is good, less good, or a warning sign that was not there. */
enum class ChangeTone(val key: String) { Better("better"), Worse("worse"), Warning("warning") }

/** One thing that changed. [detail] has the numbers; null until the person has the Deep Dive on the newer report. */
data class CompanyChange(val tone: ChangeTone, val text: String, val detail: String? = null)

/**
 * A company at the person's last Deep Dive against its newest report (`GET /v1/companies/:ticker/what-changed`,
 * DECISIONS D35).
 */
data class WhatChangedView(
    val ticker: String,
    val company: String,
    /** "2026-Q2": the Deep Dive the person had. */
    val before: String,
    val beforeReportId: String,
    val beforeGotAt: String?,
    /** They paid for it; false for a free one. */
    val beforePaid: Boolean,
    /** The newer period, and the day its report came out. */
    val after: String,
    val afterFiled: String?,
    /** The Deep Dive on the newer period; null until the person has it. */
    val afterReportId: String?,
    /** Null: the two cannot be compared. Empty: nothing big changed. */
    val changes: List<CompanyChange>?,
    /** What the update is sold as; null when it costs nothing, or is theirs already. */
    val product: DeepDiveProduct?,
    /** There is a Deep Dive on the newer period to get, or to open. */
    val isAvailable: Boolean,
    /** Google's own text for [product] ("€4.99"); null until Google has answered. */
    val price: String? = null,
) {
    val isTheirs: Boolean get() = afterReportId != null

    /** The two can stand next to each other: a year with a year, or a quarter with a quarter (D21). */
    val isLikeForLike: Boolean
        get() = (ReportPeriod.parse(before)?.quarter == null) == (ReportPeriod.parse(after)?.quarter == null)

    /** Still true for a person whose Deep Dives on it are [held]: one that has arrived since makes it old. */
    fun fits(held: List<ReportHistoryItem>): Boolean = held.any { it.reportId == beforeReportId } &&
        (isTheirs || held.none { it.filingPeriod?.trim().equals(after, ignoreCase = true) })
}

object WhatChangedParser {
    /** Null when there is nothing newer than the person's last Deep Dive. Never throws. */
    fun parse(json: JSONObject?): WhatChangedView? {
        val data = json?.optJSONObject("data") ?: return null
        val update = data.optJSONObject("update") ?: return null
        val before = update.optJSONObject("before") ?: return null
        val after = update.optJSONObject("after") ?: return null
        val ticker = data.text("ticker")?.uppercase() ?: return null
        return WhatChangedView(
            ticker = ticker,
            company = data.text("company") ?: ticker,
            before = before.period() ?: return null,
            beforeReportId = before.text("report_id") ?: return null,
            beforeGotAt = before.text("got_at"),
            beforePaid = before.optBoolean("paid", false),
            after = after.period() ?: return null,
            afterFiled = after.text("filed"),
            afterReportId = after.text("report_id"),
            changes = update.optJSONArray("changes")?.let(::changes),
            product = update.text("product")?.let(DeepDiveProduct::of),
            isAvailable = update.optBoolean("available", false),
        )
    }

    private fun changes(list: JSONArray): List<CompanyChange> = (0 until list.length()).mapNotNull { i ->
        val o = list.optJSONObject(i) ?: return@mapNotNull null
        val tone = ChangeTone.entries.find { it.key == o.text("tone") } ?: return@mapNotNull null
        CompanyChange(tone, o.text("text") ?: return@mapNotNull null, o.text("detail"))
    }

    private fun JSONObject.period(): String? = text("period")?.takeIf { ReportPeriod.parse(it) != null }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }
}
