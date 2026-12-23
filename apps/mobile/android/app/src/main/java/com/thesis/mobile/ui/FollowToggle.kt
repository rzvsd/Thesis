package com.thesis.mobile.ui

/**
 * [list] as a report bookmark wants it (phone test D-02): [ticker] added at the end when [on] and missing, removed
 * (any case) when off. Other names keep their order.
 */
internal fun withFollow(list: List<String>, ticker: String, on: Boolean): List<String> {
    val has = list.any { it.equals(ticker, ignoreCase = true) }
    return when {
        on && !has -> list + ticker
        !on && has -> list.filterNot { it.equals(ticker, ignoreCase = true) }
        else -> list
    }
}
