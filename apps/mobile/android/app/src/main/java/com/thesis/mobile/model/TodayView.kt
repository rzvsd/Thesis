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
    /** The SEC could not be read just now: this is an older copy, or nothing yet. */
    val stale: Boolean = false,
    /** Its sales by quarter; null when it does not report by quarter or gave no total. */
    val sales: TodaySalesView? = null,
    /** Its last results announcement, to read. */
    val resultsUrl: String? = null,
    /** A report that is newer than the person's last Deep Dive on it. */
    val newerReport: TodayNewerReport? = null,
) {
    /** We know nothing about it yet: it is still to be read, or the SEC could not be read. Nobody can say it is quiet. */
    val isUnread: Boolean get() = pending || (stale && news.isEmpty() && lastResults == null)
}

/** A company's sales by quarter, as far as its reports to the SEC give them. */
data class TodaySalesView(
    /** "USD". */
    val currency: String,
    /** The newest quarter with sales. */
    val last: TodayQuarterView?,
    /** The quarter that comes after [last]: what its next report is about. */
    val next: TodayNextQuarterView?,
    /** The results of [next] are out, but the full report that carries its sales is not. */
    val awaiting: Boolean,
    /**
     * Growth against the same quarter a year before, in percent, for the newest eight quarters, oldest first. Null when
     * a quarter is missing or the two are not of the same length.
     */
    val growth: List<Double?>,
)

data class TodayQuarterView(
    val start: LocalDate,
    val end: LocalDate,
    val sales: Double,
    /** Sales of the same quarter a year before, and its days. */
    val yearAgo: Double?,
    val yearAgoStart: LocalDate?,
    val yearAgoEnd: LocalDate?,
    /** In percent; null when it is unknown or the two quarters are not of the same length. */
    val growth: Double?,
    /** The day the report with these sales reached the SEC. */
    val filed: LocalDate?,
)

/** A quarter without sales yet. [start] and [end] are worked out from the quarters before it. */
data class TodayNextQuarterView(
    val start: LocalDate,
    val end: LocalDate,
    val yearAgo: Double?,
    val yearAgoStart: LocalDate?,
    val yearAgoEnd: LocalDate?,
)

data class TodayNewsView(
    /** The company published its results (not only the full report or other news). */
    val isResults: Boolean,
    /** To read after the company's name: "published its latest results". */
    val did: String,
    val at: Instant,
    /** The filing itself, at the SEC. */
    val url: String? = null,
)

/** [changes]: how many things changed since; null when that cannot be said. */
data class TodayNewerReport(val period: String, val changes: Int?)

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
    /** How much it matters, 0 to 1: the height of its hill. Null from an older server: go by the kind. */
    val weight: Double? = null,
    /** Its name in one or two words, for the landscape ("Fed", "Jobs"); null for a date too small to name there. */
    val tag: String? = null,
) {
    /** The first day in the reader's own time zone. */
    fun firstDay(zone: ZoneId): LocalDate = at?.atZone(zone)?.toLocalDate() ?: start

    /** Never before [firstDay]: an evening in New York can be the next day here. */
    fun lastDay(zone: ZoneId): LocalDate = firstDay(zone).let { first -> end?.coerceAtLeast(first) ?: first }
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
                TodayNewsView(isResults = n.text("kind") == "results", did = did, at = at, url = link(n.text("url")))
            }.sortedByDescending { it.at },
            lastResults = instant(o.text("last_results")),
            nextResults = o.optJSONObject("next_results")?.let { next ->
                date(next.text("date"))?.let { TodayNextResults(it, next.optBoolean("confirmed", false)) }
            },
            keyNumbers = o.optJSONObject("key_numbers")?.let(CompanyFactsParser::keyNumbers),
            stale = o.optBoolean("stale", false),
            sales = o.optJSONObject("sales")?.let(::sales),
            resultsUrl = link(o.text("results_url")),
            newerReport = o.optJSONObject("newer_report")?.let { newer ->
                val period = newer.text("period")?.takeIf { ReportPeriod.parse(it) != null } ?: return@let null
                TodayNewerReport(period, newer.number("changes")?.toInt())
            },
        )
    }

    private fun sales(o: JSONObject): TodaySalesView? {
        val last = o.optJSONObject("last")?.let { q ->
            TodayQuarterView(
                start = date(q.text("start")) ?: return@let null,
                end = date(q.text("end")) ?: return@let null,
                sales = q.number("sales") ?: return@let null,
                yearAgo = q.number("year_ago"),
                yearAgoStart = date(q.text("year_ago_start")),
                yearAgoEnd = date(q.text("year_ago_end")),
                growth = q.number("growth"),
                filed = date(q.text("filed")),
            )
        }
        val next = o.optJSONObject("next")?.let { q ->
            TodayNextQuarterView(
                start = date(q.text("start")) ?: return@let null,
                end = date(q.text("end")) ?: return@let null,
                yearAgo = q.number("year_ago"),
                yearAgoStart = date(q.text("year_ago_start")),
                yearAgoEnd = date(q.text("year_ago_end")),
            )
        }
        if (last == null && next == null) return null
        val growth = o.optJSONArray("growth")
        return TodaySalesView(
            currency = o.text("currency") ?: "USD",
            last = last,
            next = next,
            awaiting = o.optBoolean("awaiting", false),
            growth = (0 until (growth?.length() ?: 0)).map { i -> growth?.optDouble(i)?.takeIf { it.isFinite() } },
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
            weight = o.number("weight")?.coerceIn(0.0, 1.0),
            tag = o.text("tag"),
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

    /** Only an https link is ever opened. */
    private fun link(raw: String?): String? = raw?.takeIf { it.startsWith("https://") }

    private fun JSONObject.number(key: String): Double? = if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }

    private fun JSONArray?.objects(): List<JSONObject> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }
}
