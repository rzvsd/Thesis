package com.thesis.mobile.ui.copy

/** Words of "Boss trades" on the company page: its own bosses buying and selling its shares. */
object InsiderCopy {
    const val KICKER = "Boss trades"
    const val DECK = "Bosses and board members must tell the SEC about each purchase and sale of their own company’s shares. " +
        "This covers the last 12 months."
    const val HOW_TO_READ = "Buying is rare, because they pay with their own money. A sale says less: many are planned months " +
        "ahead, or simply pay for something."

    private fun times(n: Int): String = when (n) {
        1 -> "once"
        2 -> "twice"
        else -> "$n times"
    }

    fun headline(bought: Int, sold: Int): String = when {
        bought == 0 && sold == 0 -> "No boss trades reported in the last year"
        bought == 0 -> "Bosses sold ${times(sold)} and never bought"
        sold == 0 -> "Bosses bought ${times(bought)} and never sold"
        else -> "Bosses bought ${times(bought)} and sold ${times(sold)}"
    }

    /** "Sold 20 times: 42,294 shares for $14.2M". */
    fun trade(bought: Boolean, times: Int, shares: String, value: String?): String =
        "${if (bought) "Bought" else "Sold"} ${times(times)}: $shares shares" + (value?.let { " for $it" } ?: "")

    /** "All planned in advance. Latest 22 Dec". */
    fun detail(planned: Int, times: Int, latest: String): String = listOfNotNull(
        when {
            planned <= 0 -> null
            times == 1 -> "Planned in advance."
            planned >= times -> "All planned in advance."
            else -> "$planned of $times planned in advance."
        },
        if (times == 1) "On $latest" else "Latest $latest",
    ).joinToString(" ")

    const val PARTIAL = "This company has very many reports. Only the newest are counted here."
    const val SEC_DOWN = "The SEC site did not answer just now. Newer trades may be missing."
    const val READING_HEADLINE = "Reading the reports"
    const val READING = "Thesis is reading the reports at the SEC. The first time takes up to half a minute."
    const val NOT_READ_HEADLINE = "These did not load"
    const val NOT_READ = "The SEC site did not answer. Open this page again later."
}
