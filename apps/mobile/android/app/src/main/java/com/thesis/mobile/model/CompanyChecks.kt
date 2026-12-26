package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

/** What a check can watch. A key the app does not know (a newer server) is kept, but not shown. */
enum class CheckMetric(val key: String, val isMoney: Boolean = false) {
    SalesGrowth("sales_growth"),
    ProfitGrowth("profit_growth"),
    GrossMargin("gross_margin"),
    OperatingMargin("operating_margin"),
    NetMargin("net_margin"),
    FreeCashFlow("free_cash_flow", isMoney = true);

    companion object {
        fun of(key: String?): CheckMetric? = entries.firstOrNull { it.key == key }
    }
}

enum class CheckDirection(val key: String) { Above("above"), Below("below") }

enum class CheckStatus { Holds, Broken, NotReported }

/** The time a [CheckReading] covers. */
enum class CheckBasis(val key: String) { Quarter("quarter"), TwelveMonths("twelve_months"), Year("year") }

/** The newest number: percent, or millions of the company's currency. */
data class CheckReading(val value: Double, val periodEnd: String?, val basis: CheckBasis?)

/** One check as the server keeps it. Exactly on the [limit] still holds, in both directions. */
data class CompanyCheckView(
    val id: String,
    val metric: CheckMetric,
    val direction: CheckDirection,
    val limit: Double,
    val status: CheckStatus,
    /** Null when the company did not report it. */
    val reading: CheckReading?,
)

/** A line to save: [id] is null for a new one. [metric] is the server's key. */
data class CheckDraft(val id: String?, val metric: String, val direction: String, val limit: Double)

/** A person's own checks on a company, and what they can choose from (`GET /v1/companies/:ticker/checks`). */
data class CompanyChecksView(
    val ticker: String,
    val checks: List<CompanyCheckView>,
    /** The newest number of every metric; null when the company did not report it. */
    val readings: Map<CheckMetric, CheckReading?>,
    val currency: String,
    val maxChecks: Int,
    /** False when the person switched off the alert that tells them about a check. */
    val alerts: Boolean,
    /** Checks this version of the app cannot show. A save replaces the whole list, so they are sent back as they were. */
    val unknown: List<CheckDraft> = emptyList(),
) {
    val isFull: Boolean get() = checks.size + unknown.size >= maxChecks

    /** The whole list with [draft] added, or put in place of the check with its id. */
    fun with(draft: CheckDraft): List<CheckDraft> {
        val mine = checks.map { if (it.id == draft.id) draft else it.toDraft() }
        return (if (draft.id == null) mine + draft else mine) + unknown
    }

    fun without(id: String): List<CheckDraft> = checks.filterNot { it.id == id }.map { it.toDraft() } + unknown

    private fun CompanyCheckView.toDraft() = CheckDraft(id, metric.key, direction.key, limit)
}

object CompanyChecksParser {

    /** The answer of `GET` and `PUT /v1/companies/:ticker/checks`; null when it has no ticker. Never throws. */
    fun parse(json: JSONObject?): CompanyChecksView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.text("ticker")?.uppercase() ?: return null
        val rows = data.optJSONArray("checks").objects()
        val metrics = data.optJSONArray("metrics").objects()
        return CompanyChecksView(
            ticker = ticker,
            checks = rows.mapNotNull(::check),
            readings = CheckMetric.entries.associateWith { metric ->
                metrics.firstOrNull { it.text("metric") == metric.key }?.let(::reading)
            },
            currency = data.text("currency") ?: "USD",
            maxChecks = data.optInt("max_checks", 0).takeIf { it > 0 } ?: MAX_CHECKS,
            alerts = data.optBoolean("alerts", true),
            unknown = rows.filter { check(it) == null }.mapNotNull(::draft),
        )
    }

    /** The body of a save: the whole list. */
    fun body(checks: List<CheckDraft>): JSONObject = JSONObject().put(
        "checks",
        JSONArray().apply {
            checks.forEach { c ->
                put(
                    JSONObject().putOpt("id", c.id).put("metric", c.metric).put("direction", c.direction).put("limit", c.limit)
                )
            }
        },
    )

    private fun check(o: JSONObject): CompanyCheckView? {
        val reading = reading(o)
        return CompanyCheckView(
            id = o.text("id") ?: return null,
            metric = CheckMetric.of(o.text("metric")) ?: return null,
            direction = CheckDirection.entries.firstOrNull { it.key == o.text("direction") } ?: return null,
            limit = o.number("limit") ?: return null,
            // Without a number there is nothing to judge, whatever the state says.
            status = when (o.text("status").takeIf { reading != null }) {
                "holds" -> CheckStatus.Holds
                "broken" -> CheckStatus.Broken
                else -> CheckStatus.NotReported
            },
            reading = reading,
        )
    }

    private fun draft(o: JSONObject): CheckDraft? {
        val metric = o.text("metric") ?: return null
        val direction = o.text("direction") ?: return null
        val limit = o.number("limit") ?: return null
        return CheckDraft(o.text("id"), metric, direction, limit)
    }

    private fun reading(o: JSONObject): CheckReading? = o.number("value")?.let { value ->
        CheckReading(value, o.text("period_end"), CheckBasis.entries.firstOrNull { it.key == o.text("basis") })
    }

    private const val MAX_CHECKS = 5

    private fun JSONArray?.objects(): List<JSONObject> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }

    private fun JSONObject.number(key: String): Double? =
        if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }
}
