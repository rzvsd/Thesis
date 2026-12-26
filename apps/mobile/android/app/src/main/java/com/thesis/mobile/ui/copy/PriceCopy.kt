package com.thesis.mobile.ui.copy

/** Words of "Share price" on the company page: one price a month from the SEC, always with its day. */
object PriceCopy {
    const val KICKER = "Share price"
    const val SOURCE = "Source: SEC, 2 to 5 weeks late"
    const val HOW = "How to read this"
    const val ALL = "All"

    fun yearsLabel(years: Int): String = if (years == 1) "1 year" else "$years years"

    private fun inYears(years: Int): String = when (years) {
        1 -> "in one year"
        5 -> "in five years"
        10 -> "in ten years"
        else -> "in $years years"
    }

    /** "Up 124% in five years"; [years] null: the whole time there are prices, "Down 12% since March 2024". */
    fun headline(change: Int, years: Int?, since: String): String {
        val time = years?.let(::inYears) ?: "since $since"
        return when {
            change > 0 -> "Up ${thousands(change)}% $time"
            change < 0 -> "Down ${-change}% $time"
            else -> "About the same ${if (years == null) "as in $since" else "as ${ago(years)}"}"
        }
    }

    private fun ago(years: Int): String = if (years == 1) "one year ago" else if (years == 5) "five years ago" else "ten years ago"

    private fun thousands(n: Int): String = n.toString().reversed().chunked(3).joinToString(",").reversed()

    /** "One price a month, up to 27 Nov. This is not today’s price." */
    fun deck(lastDay: String): String = "One price a month, up to $lastDay. This is not today’s price."

    fun lastPrice(day: String): String = "Last price we have, $day"

    const val AGAINST_PROFIT = "Price against yearly profit"
    const val FIVE_YEARS_AGO = "The same, five years ago"
    const val LOSS = "The company made a loss"

    fun times(times: String): String = "$times times"
    fun against(price: String, eps: String): String = "$price against $eps a share"
    fun meaning(dollars: String, company: String): String =
        "At this price you pay $dollars for every \$1 $company earns in a year."

    const val METHOD = "Twice a month the SEC publishes a file with share prices. Thesis keeps one price a month from it. " +
        "The files come out 2 to 5 weeks later, so the chart never shows today’s price. Older prices are changed to fit today’s " +
        "number of shares after a share split. Dividends are not counted. If the company once gave a part of itself to its " +
        "shareholders, the chart shows that as a fall."
    const val METHOD_SOURCE = "SEC, fails-to-deliver files"
    const val AGAINST_PROFIT_DEFINITION = "The share price divided by the profit per share of the last full year. A high number " +
        "often means that people expect the profit to grow."
    const val AGAINST_PROFIT_DERIVATION = "Share price ÷ yearly profit per share"
    const val PRICE_INPUT = "Share price"
    const val PROFIT_INPUT = "Profit per share"
}
