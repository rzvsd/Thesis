package com.thesis.mobile.model

import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject

/** The Today page (`GET /v1/today`): the followed companies and the dates of the next six weeks. */
data class TodayView(
    val asOf: Instant?,
    /** The shared dates (economy, world, market) are known until this day. */
    val calendarUntil: LocalDate?,
    /** The next part of the companies to ask for; null when every company has been read. */
    val nextPart: Int?,
    val companies: List<TodayCompanyView>,
    val events: List<TodayEventView>,
)

data class TodayCompanyView(
    val ticker: String,
    val name: String,
    val pending: Boolean = false,
    /** What it published in the last seven days, newest first. */
    val news: List<TodayNewsView> = emptyList(),
    val lastResults: Instant? = null,
    val nextResults: TodayNextResults? = null,
    val keyNumbers: CompanyKeyNumbersView? = null,
)

data class TodayNewsView(
    /** The company published its results (not only the full report or other news). */
    val isResults: Boolean,
    /** To read after the company's name: "published its latest results". */
    val did: String,
    val at: Instant,
)

data class TodayNextResults(val date: LocalDate, val confirmed: Boolean)

enum class TodayEventKind { Company, Economy, World, Market }

data class TodayEventView(
    val id: String,
    val kind: TodayEventKind,
    val start: LocalDate,
    val end: LocalDate? = null,
    /** The exact moment, when there is one. */
    val at: Instant? = null,
    val short: String,
    val title: String,
    val text: String,
    val confirmed: Boolean = true,
    val ticker: String? = null,
    val figures: TodayFigures? = null,
    val points: TodayPoints? = null,
) {
    /** The first day in the reader's own time zone. */
    fun firstDay(zone: ZoneId): LocalDate = at?.atZone(zone)?.toLocalDate() ?: start

    fun lastDay(zone: ZoneId): LocalDate = end ?: firstDay(zone)
}

data class TodayFigures(val title: String, val rows: List<TodayFigure>)

data class TodayFigure(val label: String, val value: Double, val shown: String, val guess: Boolean = false)

data class TodayPoints(val title: String, val items: List<String>)

/** A date the user asked to be reminded of. */
data class TodayReminder(val id: String, val day: LocalDate, val title: String, val text: String)

object TodayParser {

    /** The answer of `GET /v1/today`; null when it is not one. Never throws: a broken row is left out. */
    fun parse(json: JSONObject?): TodayView? {
        val data = json?.optJSONObject("data") ?: return null
        if (data.optJSONArray("events") == null) return null
        return TodayView(
            asOf = instant(data.text("as_of")),
            calendarUntil = date(data.text("calendar_until")),
            nextPart = if (data.isNull("next_part")) null else data.optInt("next_part", 0).takeIf { it > 0 },
            companies = data.optJSONArray("companies").objects().mapNotNull(::company),
            events = data.optJSONArray("events").objects().mapNotNull(::event),
        )
    }

    private fun company(o: JSONObject): TodayCompanyView? {
        val ticker = o.text("ticker")?.uppercase() ?: return null
        return TodayCompanyView(
            ticker = ticker,
            name = o.text("name") ?: ticker,
            pending = o.optBoolean("pending", false),
            news = o.optJSONArray("news").objects().mapNotNull { n ->
                val did = n.text("did") ?: return@mapNotNull null
                val at = instant(n.text("accepted_at")) ?: return@mapNotNull null
                TodayNewsView(isResults = n.text("kind") == "results", did = did, at = at)
            }.sortedByDescending { it.at },
            lastResults = instant(o.text("last_results")),
            nextResults = o.optJSONObject("next_results")?.let { next ->
                date(next.text("date"))?.let { TodayNextResults(it, next.optBoolean("confirmed", false)) }
            },
            keyNumbers = o.optJSONObject("key_numbers")?.let(CompanyFactsParser::keyNumbers),
        )
    }

    private fun event(o: JSONObject): TodayEventView? {
        val kind = when (o.text("kind")) {
            "company" -> TodayEventKind.Company
            "economy" -> TodayEventKind.Economy
            "world" -> TodayEventKind.World
            "market" -> TodayEventKind.Market
            else -> return null
        }
        val title = o.text("title") ?: return null
        return TodayEventView(
            id = o.text("id") ?: return null,
            kind = kind,
            start = date(o.text("start")) ?: return null,
            end = date(o.text("end")),
            at = instant(o.text("at")),
            short = o.text("short") ?: title,
            title = title,
            text = o.text("text").orEmpty(),
            confirmed = o.optBoolean("confirmed", true),
            ticker = o.text("ticker"),
            figures = o.optJSONObject("figures")?.let { f ->
                val rows = f.optJSONArray("rows").objects().mapNotNull { r ->
                    val value = r.optDouble("value").takeIf { it.isFinite() } ?: return@mapNotNull null
                    TodayFigure(r.text("label").orEmpty(), value, r.text("shown") ?: return@mapNotNull null, r.optBoolean("guess", false))
                }
                rows.takeIf { it.isNotEmpty() }?.let { TodayFigures(f.text("title").orEmpty(), it) }
            },
            points = o.optJSONObject("points")?.let { p ->
                val items = p.optJSONArray("items")
                val texts = (0 until (items?.length() ?: 0)).mapNotNull { items?.optString(it)?.trim()?.ifBlank { null } }
                texts.takeIf { it.isNotEmpty() }?.let { TodayPoints(p.text("title").orEmpty(), it) }
            },
        )
    }

    private fun date(raw: String?): LocalDate? = raw?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    private fun instant(raw: String?): Instant? =
        raw?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }

    private fun JSONArray?.objects(): List<JSONObject> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }
}
