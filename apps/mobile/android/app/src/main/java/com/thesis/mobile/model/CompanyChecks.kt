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

enum class CheckDirection(val key: String) {
    Above("above"), Below("below");

    /** The server's rule: exactly on the line still holds. */
    fun holds(value: Double, limit: Double): Boolean = if (this == Above) value >= limit else value <= limit
}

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
    /** The same number one period earlier; null when there is none to compare with. */
    val previous: CheckReading? = null,
) {
    /** Broken by the newest results: it still held one period earlier. */
    val isNewlyBroken: Boolean
        get() = status == CheckStatus.Broken && previous != null && direction.holds(previous.value, limit)
}

/** A line to save: [id] is null for a new one. [metric] is the server's key. */
data class CheckDraft(val id: String?, val metric: String, val direction: String, val limit: Double)

/** What a person did to one line. */
sealed interface CheckChange {
    /** A new line, or another one in the place of the check with its id. */
    data class Put(val draft: CheckDraft) : CheckChange
    data class Remove(val id: String) : CheckChange
}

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
    /** The SEC has a newer report than its number files, and so than these numbers. */
    val behind: Boolean = false,
) {
    val isFull: Boolean get() = checks.size + unknown.size >= maxChecks

    /** The whole list after [change], to save. */
    fun after(change: CheckChange): List<CheckDraft> = when (change) {
        is CheckChange.Put -> with(change.draft)
        is CheckChange.Remove -> without(change.id)
    }

    /**
     * The whole list with [draft] added, or put in place of the check with its id. A new line on a number and direction
     * that is there already (the same save sent twice) takes that one's place: the server refuses two of them. One whose
     * check is gone meanwhile becomes a new line.
     */
    fun with(draft: CheckDraft): List<CheckDraft> {
        val place = checks.firstOrNull { it.id == draft.id }
            ?: checks.firstOrNull { it.metric.key == draft.metric && it.direction.key == draft.direction }
        val line = draft.copy(id = place?.id)
        val mine = checks.map { if (it === place) line else it.toDraft() }
        return (if (place == null) mine + line else mine) + unknown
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
            behind = data.optBoolean("behind", false),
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
            previous = o.number("previous_value")?.let { CheckReading(it, o.text("previous_period_end"), reading?.basis) },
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
