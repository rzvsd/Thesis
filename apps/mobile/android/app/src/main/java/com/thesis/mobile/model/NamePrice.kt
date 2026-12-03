package com.thesis.mobile.model

import org.json.JSONObject

/**
 * The last end-of-day close of a followed name and the day's change, from `GET /watchlist/prices` (phone test N-03).
 * A dated close, never a live quote: [marketDate] is shown beside it (principle 14). With no licensed price provider
 * configured the server returns no rows, and the board shows no price rather than a wrong one.
 */
data class NamePriceView(
    val ticker: String,
    val close: Double,
    /** The trading day of [close], "2026-12-01". */
    val marketDate: String,
    val previousClose: Double?,
    /** Percent change from [previousClose] to [close] ("1.25" for +1.25 %); null without a previous close. */
    val changePct: Double?,
)

/** A `/watchlist/prices` answer: closes by ticker, and company names for every followed name the server knows. */
data class NamePriceBoard(
    val prices: Map<String, NamePriceView>,
    /** Upper-case ticker to company name, from the ticker registry (phone re-test R-4: new names had only a ticker). */
    val companies: Map<String, String>,
)

object NamePriceParser {

    /** Prices and company names of a `/watchlist/prices` answer. Never throws. */
    fun parseBoard(json: JSONObject?): NamePriceBoard = NamePriceBoard(parse(json), parseCompanies(json))

    /** The answer's `companies` object by upper-case ticker; blank names are skipped. Never throws. */
    fun parseCompanies(json: JSONObject?): Map<String, String> {
        val obj = json?.optJSONObject("companies") ?: return emptyMap()
        val out = LinkedHashMap<String, String>()
        for (key in obj.keys()) {
            val ticker = key.trim().uppercase().ifBlank { null } ?: continue
            val name = obj.optString(key, "").trim().ifBlank { null } ?: continue
            out[ticker] = name
        }
        return out
    }

    /** Rows of a `/watchlist/prices` answer by upper-case ticker; rows without a positive close are skipped. Never throws. */
    fun parse(json: JSONObject?): Map<String, NamePriceView> {
        val rows = json?.optJSONArray("data") ?: return emptyMap()
        val out = LinkedHashMap<String, NamePriceView>()
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            val ticker = row.optString("ticker", "").trim().uppercase().ifBlank { null } ?: continue
            val close = row.finite("close")?.takeIf { it > 0 } ?: continue
            val day = row.optString("market_date", "").trim().takeIf { IsoDay.matches(it) } ?: continue
            val previous = row.finite("previous_close")?.takeIf { it > 0 }
            val pct = row.finite("change_pct")
                ?: previous?.let { (close - it) / it * 100.0 }
            out[ticker] = NamePriceView(ticker, close, day, previous, pct.takeIf { previous != null })
        }
        return out
    }

    private val IsoDay = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    private fun JSONObject.finite(key: String): Double? {
        if (!has(key) || isNull(key)) return null
        val v = optDouble(key)
        return v.takeIf { !it.isNaN() && !it.isInfinite() }
    }
}
