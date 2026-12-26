package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

/**
 * How the person set up Research and its tools, kept on this phone only (SessionStore holds the encoded text). Empty
 * means "as Thesis ships it" everywhere, so a new default reaches everyone who did not change it.
 */
data class ResearchSettings(
    /** The companies of the last comparison, in order; empty before the first one. */
    val compareTickers: List<String> = emptyList(),
    /** The rows Compare shows, by the row's name; null for the usual rows. */
    val compareRows: List<String>? = null,
    /** Macro Stress: how much an input counts, by its id. 1 is normal and is not stored, 0 is off. */
    val macroWeights: Map<String, Double> = emptyMap(),
    /** Scenario Stress: the size of a shock, by scenario id. */
    val shocks: Map<String, Double> = emptyMap(),
    /** Scenario Stress: the companies to test; empty for every name the person follows. */
    val stressTickers: List<String> = emptyList(),
    /** The company last opened in the DCF calculator. */
    val dcfTicker: String? = null,
    /** What the person set in the calculator, by ticker; the latest one last. */
    val dcf: Map<String, DcfChoice> = emptyMap(),
    /** The number the chart of Compare shows, by the row's name; null for sales. */
    val compareChart: String? = null,
    /** Companies taken off the person's list, the latest last: Research leaves them out until one is opened again. */
    val removed: List<String> = emptyList(),
    /** When the person last pressed "Clear" in Research (epoch ms); 0 for never. */
    val recentClearedAtMs: Long = 0L,
) {
    /** The person took [ticker] off their list: it leaves Research, and no tool opens with it. */
    fun without(ticker: String): ResearchSettings {
        val symbol = ticker.trim().uppercase().ifBlank { return this }
        val key = tickerKey(symbol)
        return toolsKeep { it != key }.copy(removed = (removed.filter { tickerKey(it) != key } + symbol).takeLast(REMOVED_MAX))
    }

    /** The person follows [ticker] again or opened its Deep Dive: Research shows it again. */
    fun with(ticker: String?): ResearchSettings {
        val key = tickerKey(ticker ?: return this)
        return if (removed.any { tickerKey(it) == key }) copy(removed = removed.filter { tickerKey(it) != key }) else this
    }

    /**
     * The person cleared Research at [atMs]: "Opened recently" starts again from there, and the tools open with no
     * company but the [followed] ones. What they typed in the calculator stays.
     */
    fun cleared(atMs: Long, followed: List<String>): ResearchSettings {
        val keys = followed.map(::tickerKey).toSet()
        return toolsKeep { it in keys }.copy(recentClearedAtMs = atMs)
    }

    /** The companies the tools open with, only those whose [tickerKey] passes [keep]. */
    private fun toolsKeep(keep: (String) -> Boolean): ResearchSettings = copy(
        compareTickers = compareTickers.filter { keep(tickerKey(it)) },
        stressTickers = stressTickers.filter { keep(tickerKey(it)) },
        dcfTicker = dcfTicker?.takeIf { keep(tickerKey(it)) },
    )

    /** [choice] for [ticker], newest last; an empty choice forgets the company. Keeps the [DCF_MAX] newest. */
    fun withDcf(ticker: String, choice: DcfChoice): ResearchSettings {
        val others = dcf - ticker
        if (choice.isEmpty) return copy(dcf = others)
        val kept = others.entries.toList().takeLast(DCF_MAX - 1).associate { it.key to it.value }
        return copy(dcf = kept + (ticker to choice))
    }

    fun withMacroWeight(id: String, weight: Double): ResearchSettings =
        copy(macroWeights = if (weight == 1.0) macroWeights - id else macroWeights + (id to weight))

    /** The size of scenario [id]'s shock; [usual] is not stored. */
    fun withShock(id: String, size: Double, usual: Double): ResearchSettings =
        copy(shocks = if (size == usual) shocks - id else shocks + (id to size))

    companion object {
        const val COMPARE_MAX = 5

        /** The server takes at most this many companies in one Scenario Stress run: as many as a person can follow. */
        const val STRESS_MAX = 50
        const val DCF_MAX = 50
        const val REMOVED_MAX = 500

        fun encode(s: ResearchSettings): String = JSONObject().apply {
            put("compare_tickers", JSONArray(s.compareTickers))
            s.compareRows?.let { put("compare_rows", JSONArray(it)) }
            put("macro_weights", numbers(s.macroWeights))
            put("shocks", numbers(s.shocks))
            put("stress_tickers", JSONArray(s.stressTickers))
            s.dcfTicker?.let { put("dcf_ticker", it) }
            // An array, since a JSON object does not promise to keep the order.
            put("dcf", JSONArray(s.dcf.map { (ticker, choice) -> dcfJson(ticker, choice) }))
            s.compareChart?.let { put("compare_chart", it) }
            put("removed", JSONArray(s.removed))
            put("recent_cleared_at", s.recentClearedAtMs)
        }.toString()

        /** The stored settings; whatever is missing or unreadable is as shipped (never throws). */
        fun decode(raw: String?): ResearchSettings {
            val json = raw?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return ResearchSettings()
            return ResearchSettings(
                compareTickers = tickers(json.optJSONArray("compare_tickers"), COMPARE_MAX),
                compareRows = json.optJSONArray("compare_rows")?.let(::texts),
                macroWeights = json.optJSONObject("macro_weights").numbers().filterValues { it >= 0 },
                shocks = json.optJSONObject("shocks").numbers(),
                stressTickers = tickers(json.optJSONArray("stress_tickers"), STRESS_MAX),
                dcfTicker = json.optString("dcf_ticker").trim().uppercase().ifBlank { null },
                dcf = json.optJSONArray("dcf").let { rows ->
                    (0 until (rows?.length() ?: 0)).mapNotNull { i -> rows?.optJSONObject(i)?.let(::dcfOf) }.toMap()
                },
                compareChart = json.optString("compare_chart").trim().ifBlank { null },
                removed = tickers(json.optJSONArray("removed"), REMOVED_MAX),
                recentClearedAtMs = json.optLong("recent_cleared_at", 0L).coerceAtLeast(0L),
            )
        }

        private fun numbers(values: Map<String, Double>) =
            JSONObject().apply { values.filterValues { it.isFinite() }.forEach { (k, v) -> put(k, v) } }

        private fun JSONObject?.numbers(): Map<String, Double> =
            this?.keys()?.asSequence()?.mapNotNull { key -> number(key)?.let { key to it } }?.toMap().orEmpty()

        private fun JSONObject.number(key: String): Double? =
            if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }

        private fun texts(array: JSONArray?): List<String> =
            (0 until (array?.length() ?: 0)).mapNotNull { array?.optString(it)?.trim()?.ifBlank { null } }

        private fun tickers(array: JSONArray?, max: Int): List<String> =
            texts(array).map { it.uppercase() }.distinct().take(max)

        private fun dcfJson(ticker: String, c: DcfChoice) = JSONObject().apply {
            put("ticker", ticker)
            mapOf(
                "growth" to c.growth,
                "discount" to c.discount,
                "terminal" to c.terminal,
                "share_change" to c.shareChange,
                "price" to c.price,
                "market_cap" to c.marketCap,
                "start_cash" to c.startCash,
                "shares" to c.shares,
                "cash" to c.cash,
                "debt" to c.debt,
            ).forEach { (key, value) -> if (value != null && value.isFinite()) put(key, value) }
        }

        private fun dcfOf(json: JSONObject): Pair<String, DcfChoice>? {
            val ticker = json.optString("ticker").trim().uppercase().ifBlank { return null }
            val choice = DcfChoice(
                growth = json.number("growth"),
                discount = json.number("discount"),
                terminal = json.number("terminal"),
                shareChange = json.number("share_change"),
                price = json.number("price"),
                marketCap = json.number("market_cap"),
                startCash = json.number("start_cash"),
                shares = json.number("shares"),
                cash = json.number("cash"),
                debt = json.number("debt"),
            )
            return (ticker to choice).takeUnless { choice.isEmpty }
        }
    }
}
