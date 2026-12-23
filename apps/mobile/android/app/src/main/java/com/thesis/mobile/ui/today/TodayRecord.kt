package com.thesis.mobile.ui.today

import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.model.isCompanyNoteKey
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject

/**
 * What the phone keeps for Today between visits: the [memory] of the visit that runs, and what the last one that ended
 * [left] behind. Both are needed: a short break, or the app starting anew within it, is still the same visit.
 */
data class TodayRecord(
    val memory: TodayMemory = TodayMemory(),
    val left: TodayMemory? = null,
    /** When Today came on screen; null while it is not there. Not stored. */
    val since: Instant? = null,
) {
    /** Today comes on screen at [now]. */
    fun come(now: Instant): TodayRecord =
        copy(memory = if (left == null) memory else memory.visit(left, left.lookedAt, now), since = since ?: now)

    /**
     * Today leaves the screen at [now], with [view] on it. A notification that opens another tab passes Today by in a
     * moment: that is not a look at it, and what is new there stays new.
     */
    fun leave(view: TodayView?, now: Instant): TodayRecord {
        val looked = since != null && Duration.between(since, now) >= A_LOOK
        return copy(left = if (looked) memory.left(view, now).let { TodayMemory(it.lookedAt, it.seenNews) } else left, since = null)
    }

    fun change(block: (TodayMemory) -> TodayMemory): TodayRecord = copy(memory = block(memory))

    fun toJson(): JSONObject = JSONObject().apply {
        put("looked", look(memory))
        left?.let { put("left", look(it)) }
        put("sales", JSONObject().also { all -> memory.seenSales.forEach { (t, s) -> all.put(t, JSONArray(listOf(s.end.toString(), s.on.toString()))) } })
        put("guesses", JSONArray(memory.guesses.map { g ->
            JSONObject().put("ticker", g.ticker).put("quarter_end", g.quarterEnd.toString()).put("more", g.more).put("baseline", g.baseline)
        }))
    }

    private fun look(from: TodayMemory) = JSONObject().put("at", from.lookedAt?.toString()).put("news", JSONArray(from.seenNews))

    companion object {
        private val A_LOOK: Duration = Duration.ofSeconds(2)

        fun fromJson(json: JSONObject): TodayRecord {
            val sales = json.getJSONObject("sales")
            val guesses = json.getJSONArray("guesses")
            return TodayRecord(
                memory = looked(json.getJSONObject("looked")).copy(
                    seenSales = sales.keys().asSequence().associateWith { t ->
                        sales.getJSONArray(t).let { SeenSales(LocalDate.parse(it.getString(0)), LocalDate.parse(it.getString(1))) }
                    },
                    guesses = (0 until guesses.length()).map { guesses.getJSONObject(it) }.map {
                        TodayGuess(it.getString("ticker"), LocalDate.parse(it.getString("quarter_end")), it.getBoolean("more"), it.getDouble("baseline"))
                    },
                ),
                left = json.optJSONObject("left")?.let(::looked),
            )
        }

        private fun looked(json: JSONObject): TodayMemory {
            val news = json.getJSONArray("news")
            return TodayMemory(
                lookedAt = json.optString("at").takeIf { it.isNotEmpty() }?.let(Instant::parse),
                seenNews = (0 until news.length()).map(news::getString).toSet(),
            )
        }
    }
}

/** Your note for each company's card: the one on the company itself, else the newest one on a report about it. */
fun todayNotes(all: List<NoteTrailEntry>, zone: ZoneId): Map<String, TodayNote> =
    all.filter { it.text.isNotBlank() && !it.ticker.isNullOrBlank() }
        .groupBy { it.ticker!!.trim().uppercase() }
        .mapValues { (_, notes) ->
            val note = notes.firstOrNull { isCompanyNoteKey(it.reportId) } ?: notes.first()
            TodayNote(note.text, parseInstant(note.updatedAt)?.atZone(zone)?.toLocalDate())
        }
