package com.thesis.mobile.model

import org.json.JSONObject

/**
 * When you last opened each report, on this device (phone test D-09, D-12). The server's report list only knows
 * when a report was built (`created_at`), so Research said "You read AAPL 8 days ago" right after you opened it.
 * The app records each open here (SessionStore keeps the encoded map) and Research reads the newest of the two.
 */
object ReportOpens {
    /** Most reports remembered; the oldest opens drop first. */
    const val MAX = 50

    /** [opens] with [reportId] opened at [atMs], keeping the [MAX] newest. */
    fun record(opens: Map<String, Long>, reportId: String, atMs: Long): Map<String, Long> {
        val id = reportId.trim().ifBlank { return opens }
        val next = opens + (id to atMs)
        if (next.size <= MAX) return next
        return next.entries.sortedByDescending { it.value }.take(MAX).associate { it.key to it.value }
    }

    fun encode(opens: Map<String, Long>): String = JSONObject().apply { opens.forEach { (k, v) -> put(k, v) } }.toString()

    /** The stored map; empty when missing or unreadable (never throws). */
    fun decode(raw: String?): Map<String, Long> {
        val text = raw?.trim()?.ifBlank { null } ?: return emptyMap()
        val json = runCatching { JSONObject(text) }.getOrNull() ?: return emptyMap()
        return json.keys().asSequence().mapNotNull { key ->
            val ms = json.optLong(key, -1L)
            if (key.isBlank() || ms <= 0L) null else key to ms
        }.toMap()
    }

    /**
     * When [reportId] was last opened: the newest of its recorded open, the Continue reading item ([lastViewed],
     * when it is this report) and, failing both, [fallbackMs] (the report's build time). Null when none is known.
     */
    fun openedAtMs(reportId: String, opens: Map<String, Long>, lastViewed: LastViewedReport?, fallbackMs: Long?): Long? {
        val recorded = opens[reportId]
        val viewed = lastViewed?.takeIf { it.reportId == reportId }?.timestampMs?.takeIf { it > 0L }
        return listOfNotNull(recorded, viewed).maxOrNull() ?: fallbackMs
    }
}
