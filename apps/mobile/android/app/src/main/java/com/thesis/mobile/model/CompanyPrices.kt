package com.thesis.mobile.model

import java.time.LocalDate
import java.time.YearMonth
import org.json.JSONArray
import org.json.JSONObject

/**
 * One share price a month, up to ten years (`GET /v1/companies/:ticker/prices`), from the SEC's own files. The newest is
 * two to five weeks old, so it never shows without its day. Older prices are on today's share count.
 */
data class CompanyPricesView(
    val ticker: String,
    /** Oldest first, never empty. */
    val points: List<MonthPriceView>,
    val profitNow: PriceAgainstProfit? = null,
    val profitFiveYearsAgo: PriceAgainstProfit? = null,
) {
    val last: MonthPriceView get() = points.last()

    /** The prices from [years] years before the last one; null when the company has none from about then. */
    fun window(years: Int): List<MonthPriceView>? {
        val from = YearMonth.from(last.on).minusYears(years.toLong())
        val inside = points.filter { YearMonth.from(it.on) >= from }
        // A month without a price does not matter over five years; it does over one.
        return inside.takeIf { YearMonth.from(it.first().on) <= from.plusMonths(if (years > 1) 1 else 0) }
    }
}

data class MonthPriceView(val on: LocalDate, val price: Double)

/** The share price next to the newest yearly profit per share at that time. */
sealed interface PriceAgainstProfit {
    data class Times(val times: Double, val price: Double, val eps: Double) : PriceAgainstProfit

    /** The company made a loss that year: the number has no meaning. */
    data object Loss : PriceAgainstProfit
}

object CompanyPricesParser {
    /** Null when there is no chart: switched off, too few prices, or an answer this app cannot read. Never throws. */
    fun parse(json: JSONObject?): CompanyPricesView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.optString("ticker", "").trim().uppercase().ifBlank { return null }
        val prices = data.optJSONObject("prices") ?: return null
        val rows = prices.optJSONArray("points")
        val points = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONArray(it)?.let(::point) }.sortedBy { it.on }
        if (points.size < 2) return null
        return CompanyPricesView(ticker, points, profit(prices, "profit_now"), profit(prices, "profit_five_years_ago"))
    }

    private fun point(pair: JSONArray): MonthPriceView? {
        val on = runCatching { LocalDate.parse(pair.optString(0)) }.getOrNull() ?: return null
        val price = positive(pair.optDouble(1)) ?: return null
        return MonthPriceView(on, price)
    }

    private fun profit(prices: JSONObject, key: String): PriceAgainstProfit? {
        if (prices.opt(key) == "loss") return PriceAgainstProfit.Loss
        val o = prices.optJSONObject(key) ?: return null
        return PriceAgainstProfit.Times(
            times = positive(o.optDouble("times")) ?: return null,
            price = positive(o.optDouble("price")) ?: return null,
            eps = positive(o.optDouble("eps")) ?: return null,
        )
    }

    private fun positive(value: Double): Double? = value.takeIf { it.isFinite() && it > 0 }
}
