package com.thesis.mobile.model

import java.time.Instant
import java.time.OffsetDateTime
import org.json.JSONArray
import org.json.JSONObject

/** One year ([quarter] null) or one quarter of a company, in its own fiscal years: "2025-FY", "2026-Q2". */
data class ReportPeriod(val year: Int, val quarter: Int?) {
    /** Puts the periods of one company in order; a year ends with its fourth quarter. */
    val rank: Int get() = year * 4 + (quarter ?: 4)

    /** "2025-FY", "2026-Q2". */
    val label: String get() = if (quarter == null) "$year-FY" else "$year-Q$quarter"

    companion object {
        private val Label = Regex("""^(\d{4})-(?:FY|Q([1-4]))$""")

        fun parse(raw: String?): ReportPeriod? = Label.find(raw?.trim()?.uppercase().orEmpty())?.let { m ->
            ReportPeriod(m.groupValues[1].toInt(), m.groupValues[2].toIntOrNull())
        }
    }
}

/** A year or a quarter that a Deep Dive can be made for. Days are ISO dates, null when not known. */
data class PeriodChoice(
    /** "2025-FY" or "2026-Q2". */
    val period: String,
    val start: String? = null,
    val end: String? = null,
    val filed: String? = null,
)

/** The answer of `GET /v1/companies/:ticker/periods`; both lists newest first. */
data class PeriodChoices(
    val ticker: String,
    val company: String?,
    /** The period a Deep Dive without one is about; null when there is none. */
    val newest: String?,
    val years: List<PeriodChoice>,
    val quarters: List<PeriodChoice>,
    /** The SEC could not be read just now: the lists are older, or empty because nothing was kept yet. */
    val secUnavailable: Boolean = false,
) {
    val isEmpty: Boolean get() = years.isEmpty() && quarters.isEmpty()

    /** No quarters because the SEC did not answer: they are not loaded, which does not say that the company has none. */
    val quartersUnread: Boolean get() = secUnavailable && quarters.isEmpty()
}

object PeriodChoicesParser {
    /** Null when the answer has no ticker. Never throws. */
    fun parse(json: JSONObject?): PeriodChoices? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.text("ticker")?.uppercase() ?: return null
        val years = choices(data.optJSONArray("years")).filter { ReportPeriod.parse(it.period)?.quarter == null }
        val quarters = choices(data.optJSONArray("quarters")).filter { ReportPeriod.parse(it.period)?.quarter != null }
        return PeriodChoices(
            ticker = ticker,
            company = data.text("company"),
            newest = data.text("newest")?.takeIf { label -> (years + quarters).any { it.period == label } },
            years = years,
            quarters = quarters,
            secUnavailable = data.optBoolean("sec_unavailable", false),
        )
    }

    private fun choices(rows: JSONArray?): List<PeriodChoice> =
        (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }.mapNotNull { row ->
            val period = row.text("period")?.takeIf { ReportPeriod.parse(it) != null } ?: return@mapNotNull null
            PeriodChoice(period, row.text("period_start"), row.text("period_end"), row.text("filed"))
        }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }
}

/** Quarter Deep Dives made before this have no numbers of their quarter, so the person can get that quarter again. */
private val QUARTER_NUMBERS_SINCE: Instant = Instant.parse("2026-12-26T20:00:00Z")

/** The periods of [ticker] the person has a Deep Dive on: period to report id, the last one made when there are several. */
fun List<ReportHistoryItem>.ownedPeriods(ticker: String): Map<String, String> =
    deepDivesOn(ticker).sortedBy { madeAt(it) ?: Instant.MIN }.mapNotNull { item ->
        val label = item.filingPeriod?.trim()?.uppercase() ?: return@mapNotNull null
        val period = ReportPeriod.parse(label) ?: return@mapNotNull null
        val hasNumbers = period.quarter == null || madeAt(item)?.let { it >= QUARTER_NUMBERS_SINCE } == true
        if (hasNumbers) label to item.reportId else null
    }.toMap()

/**
 * The newest Deep Dive of a company comes last: one on an older period never does while there is another, then by period (a
 * full year says more than its own fourth quarter), then by day made. [periodOf] reads a Deep Dive's period.
 */
fun newestDeepDiveLast(
    periodOf: (ReportHistoryItem) -> ReportPeriod? = { ReportPeriod.parse(it.filingPeriod) },
): Comparator<ReportHistoryItem> = compareBy(
    { it.isCurrent },
    { periodOf(it)?.rank ?: 0 },
    { periodOf(it)?.quarter == null },
    { madeAt(it) ?: Instant.MIN },
)

/** The company's newest Deep Dive ([newestDeepDiveLast]). */
fun List<ReportHistoryItem>.newestDeepDive(ticker: String): ReportHistoryItem? =
    deepDivesOn(ticker).maxWithOrNull(newestDeepDiveLast())

private fun List<ReportHistoryItem>.deepDivesOn(ticker: String): List<ReportHistoryItem> =
    filter { it.type == "deep_dive" && it.ticker?.trim().equals(ticker.trim(), ignoreCase = true) }

private fun madeAt(item: ReportHistoryItem): Instant? =
    runCatching { OffsetDateTime.parse(item.createdAt.trim()).toInstant() }.getOrNull()
