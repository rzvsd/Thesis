package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

/** One of the eight yes/no questions behind a company's score. */
data class EightCheckView(
    /** The server's name of the question ("sales_up"). */
    val key: String,
    /** Null: the company's numbers do not answer it. */
    val passed: Boolean?,
    /** "money", "per_share", "percent" or "shares". */
    val unit: String,
    val value: Double?,
    /** The year before; for "cash_backs_profit" the profit of the same year. Null for a question on one number. */
    val before: Double?,
    /** False: a question about debt or cash that would mislead here, because money is what this company works with. */
    val asked: Boolean = true,
)

/**
 * A company's score: how many of the eight questions its newest yearly report answers with yes ([passed] of [known]).
 * Worked out on the server by fixed rules (`supabase/functions/_lib/checks/eight.ts`), the same for every company.
 */
data class EightChecksView(
    val passed: Int,
    val known: Int,
    val fiscalYear: Int,
    val currency: String,
    val checks: List<EightCheckView>,
    /** "bank", "insurer"...; null for an ordinary company. */
    val kind: String? = null,
)

/** The score of a company as far as this phone knows it. */
sealed interface CompanyScore {
    data class Known(val checks: EightChecksView) : CompanyScore

    /** Its reports were read, and they give too few yearly numbers. */
    data object TooFewNumbers : CompanyScore
}

/** A `/watchlist/checks` answer: scores by ticker, and the companies whose reports the server has not read yet. */
data class ScoreBoard(val scores: Map<String, CompanyScore>, val pending: List<String>)

object EightChecksParser {

    /** Never throws. */
    fun parseBoard(json: JSONObject?): ScoreBoard {
        val data = json?.optJSONObject("data") ?: JSONObject()
        val scores = LinkedHashMap<String, CompanyScore>()
        for (key in data.keys()) scores[key.trim().uppercase()] = score(data.optJSONObject(key))
        val pending = json?.optJSONArray("pending") ?: JSONArray()
        return ScoreBoard(
            scores = scores,
            pending = (0 until pending.length()).map { pending.optString(it).trim().uppercase() }.filter { it.isNotEmpty() },
        )
    }

    /** The `eight_checks` of one company. */
    fun score(json: JSONObject?): CompanyScore = parse(json)?.let { CompanyScore.Known(it) } ?: CompanyScore.TooFewNumbers

    private fun parse(json: JSONObject?): EightChecksView? {
        val rows = json?.optJSONArray("checks") ?: return null
        val known = json.optInt("known").takeIf { it > 0 } ?: return null
        return EightChecksView(
            passed = json.optInt("passed"),
            known = known,
            fiscalYear = json.optInt("fiscal_year"),
            currency = json.optString("currency", "USD"),
            checks = (0 until rows.length()).mapNotNull { i ->
                val row = rows.optJSONObject(i) ?: return@mapNotNull null
                EightCheckView(
                    key = row.optString("key"),
                    passed = if (row.isNull("passed")) null else row.optBoolean("passed"),
                    unit = row.optString("unit"),
                    value = row.number("value"),
                    before = row.number("before"),
                    asked = row.optBoolean("asked", true),
                )
            },
            kind = json.financialKind(),
        )
    }

    private fun JSONObject.number(key: String): Double? = if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }
}
