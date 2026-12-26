package com.thesis.mobile.model

import org.json.JSONObject

/**
 * What a company's bosses and board members bought and sold of its own shares in the last twelve months
 * (`GET /v1/companies/:ticker/insiders`), from their reports to the SEC. Jobs only, never a person's name.
 */
data class CompanyInsidersView(
    val ticker: String,
    /** False while the server has the section switched off: nothing is shown. */
    val enabled: Boolean,
    /** Reports with a purchase, and with a sale: one report is one time. */
    val boughtTimes: Int,
    val soldTimes: Int,
    /** By job, purchases first, then the largest amounts first. */
    val groups: List<InsiderGroupView>,
    /** The SEC could not be read just now: what is here may be older or missing. */
    val secUnavailable: Boolean,
    /** The company has more reports than were read; [groups] then holds the newest only. */
    val partial: Boolean = false,
    /** The server is still reading reports: ask again. The counts here are only a part. */
    val reading: Boolean = false,
)

data class InsiderGroupView(
    /** "Chief executive (CEO)". */
    val job: String,
    val bought: Boolean,
    val times: Int,
    val shares: Double,
    /** What the shares cost or brought in; null when a report gave no price. */
    val value: Double?,
    /** How many of [times] followed a plan written in advance. */
    val plannedTimes: Int,
    /** The day of the newest trade, "2026-12-22". */
    val lastOn: String,
    /** The newest report on sec.gov. */
    val url: String?,
)

object CompanyInsidersParser {
    /** Null when the answer has no ticker. Never throws. */
    fun parse(json: JSONObject?): CompanyInsidersView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.optString("ticker", "").trim().uppercase().ifBlank { return null }
        val rows = data.optJSONArray("groups")
        return CompanyInsidersView(
            ticker = ticker,
            enabled = data.optBoolean("enabled", false),
            boughtTimes = data.optInt("bought_times", 0),
            soldTimes = data.optInt("sold_times", 0),
            groups = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it)?.let(::group) },
            secUnavailable = data.optBoolean("sec_unavailable", false),
            partial = data.optBoolean("partial", false),
            reading = data.optBoolean("reading", false),
        )
    }

    private fun group(o: JSONObject): InsiderGroupView? {
        val job = o.optString("job", "").trim().ifBlank { return null }
        val lastOn = o.optString("last_on", "").trim().ifBlank { return null }
        val shares = o.optDouble("shares").takeIf { it.isFinite() && it > 0 } ?: return null
        return InsiderGroupView(
            job = job,
            bought = o.optString("side") == "bought",
            times = o.optInt("times", 1).coerceAtLeast(1),
            shares = shares,
            value = if (o.isNull("value")) null else o.optDouble("value").takeIf { it.isFinite() },
            plannedTimes = o.optInt("planned_times", 0),
            lastOn = lastOn,
            // Only a link to the SEC itself is ever opened from a row.
            url = o.optString("url", "").takeIf { it.startsWith("https://www.sec.gov/") },
        )
    }
}
