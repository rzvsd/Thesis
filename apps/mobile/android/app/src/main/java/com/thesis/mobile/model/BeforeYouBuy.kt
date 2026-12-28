package com.thesis.mobile.model

import org.json.JSONObject

/** What a Deep Dive answers about a company; the server only names the ones its numbers answer (DECISIONS D24). */
enum class DeepDiveQuestion(val key: String) {
    StrongestArgument("strongest_argument"),
    WhichLight("which_light"),
    GoodsAndBills("goods_and_bills"),
    LargestCustomer("largest_customer");

    companion object {
        /** In the server's order, best first. A question this version does not know is left out. */
        fun listFrom(data: JSONObject?): List<DeepDiveQuestion> {
            val names = data?.optJSONArray("questions") ?: return emptyList()
            return (0 until names.length()).mapNotNull { i -> entries.find { it.key == names.optString(i) } }.distinct()
        }
    }
}

/**
 * The free part of the sceptic (`GET /v1/companies/:ticker/before-you-buy`): how many of a Deep Dive's four tests fail,
 * one fact, and what the Deep Dive answers. Which test fails is not in it.
 */
data class BeforeYouBuyView(
    val ticker: String,
    val company: String,
    val fiscalYear: Int?,
    /** The last day of the year the numbers are of, "2026-01-25". */
    val periodEnd: String?,
    val failed: Int,
    val unknown: Int,
    /** The part of the year's sales that went to the largest customer, in percent; null when we do not know it. */
    val customerPercent: Int?,
    val customerPercentBefore: Int?,
    val questions: List<DeepDiveQuestion>,
    /** "bank", "insurer"...: the test on cash is not used for it and counts as [unknown]. Null for an ordinary company. */
    val kind: String? = null,
)

/** What the server calls a company whose raw material is money (DECISIONS D34); null for every other one, or an older server. */
internal fun JSONObject.financialKind(): String? = if (isNull("kind")) null else optString("kind").ifBlank { null }

object BeforeYouBuyParser {
    /** Null when the answer has no ticker or no tests. Never throws. */
    fun parse(json: JSONObject?): BeforeYouBuyView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.optString("ticker", "").trim().uppercase().ifBlank { return null }
        val tests = data.optJSONObject("tests") ?: return null
        val failed = tests.optInt("on", 0).coerceIn(0, TESTS)
        val fact = data.optJSONObject("fact")?.takeIf { it.optString("kind") == "largest_customer" }
        return BeforeYouBuyView(
            ticker = ticker,
            company = data.optString("company", "").trim().ifBlank { ticker },
            fiscalYear = data.optInt("fiscal_year").takeIf { it > 0 },
            periodEnd = data.optString("period_end", "").takeIf { it.length == DAY_LENGTH },
            failed = failed,
            unknown = tests.optInt("unknown", 0).coerceIn(0, TESTS - failed),
            customerPercent = fact.percent("percent"),
            customerPercentBefore = fact.percent("percent_before"),
            questions = DeepDiveQuestion.listFrom(data),
            kind = data.financialKind(),
        )
    }

    private fun JSONObject?.percent(key: String): Int? =
        this?.takeUnless { it.isNull(key) }?.optDouble(key)?.takeIf { it > 0 && it <= 100 }?.let { Math.round(it).toInt() }

    private const val TESTS = 4
    private const val DAY_LENGTH = 10
}
