package com.thesis.mobile.model

import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONObject

/** The weekly company stories (`GET /v1/stories`), the newest week first. */
data class StoriesView(
    /** The Sunday the next ones come. */
    val nextOn: LocalDate?,
    /** Companies the person has a Deep Dive for. */
    val companies: Int,
    val stories: List<CompanyStoryView>,
)

data class CompanyStoryView(
    val id: String,
    /** The Sunday it came. */
    val week: LocalDate,
    val ticker: String,
    val name: String,
    val headline: String,
    val text: String,
    /** The number the story is about, short ("28¢"). */
    val figure: String? = null,
    /** Two to five, or null. */
    val bars: List<StoryBarView>? = null,
    val source: StorySourceView? = null,
)

/** One column: [value] is its height, [text] what stands on it ("25¢"). */
data class StoryBarView(val label: String, val value: Double, val text: String)

data class StorySourceView(val title: String, val url: String?, val date: LocalDate?)

object StoriesParser {
    private val BARS = 2..5

    /** Null when [json] is not an answer of `GET /v1/stories`. Never throws: a broken story is left out. */
    fun parse(json: JSONObject?): StoriesView? {
        val data = json?.optJSONObject("data") ?: return null
        val stories = data.optJSONArray("stories") ?: return null
        return StoriesView(
            nextOn = date(data.text("next_on")),
            companies = data.optInt("companies", 0).coerceAtLeast(0),
            // Pages are told apart by their id, so it is there once.
            stories = stories.objects().mapNotNull(::story).distinctBy { it.id }.sortedByDescending { it.week },
        )
    }

    private fun story(o: JSONObject): CompanyStoryView? {
        val ticker = o.text("ticker")?.uppercase() ?: return null
        val week = date(o.text("week")) ?: return null
        return CompanyStoryView(
            id = o.text("id") ?: "$ticker:$week",
            week = week,
            ticker = ticker,
            name = o.text("name") ?: ticker,
            headline = o.text("headline") ?: return null,
            text = o.text("text") ?: return null,
            figure = o.text("figure"),
            bars = bars(o.optJSONArray("bars")),
            source = o.optJSONObject("source")?.let { s ->
                s.text("title")?.let { StorySourceView(it, link(s.text("url")), date(s.text("date"))) }
            },
        )
    }

    /** All of them or none: a drawing with a column missing would tell something else. */
    private fun bars(rows: JSONArray?): List<StoryBarView>? {
        if (rows == null || rows.length() !in BARS) return null
        val bars = rows.objects().mapNotNull { b ->
            val value = if (b.isNull("value")) null else b.optDouble("value").takeIf { it.isFinite() }
            StoryBarView(b.text("label") ?: return@mapNotNull null, value ?: return@mapNotNull null, b.text("text") ?: return@mapNotNull null)
        }
        return bars.takeIf { it.size == rows.length() }
    }

    private fun date(raw: String?): LocalDate? = raw?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    /** Only an https link is ever opened. */
    private fun link(raw: String?): String? = raw?.takeIf { it.startsWith("https://") }

    private fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key, "").trim().ifBlank { null }
}
