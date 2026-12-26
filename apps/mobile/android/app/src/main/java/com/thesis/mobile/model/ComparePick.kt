package com.thesis.mobile.model

/**
 * One column of Compare: a company in one period. Without a [period] it is the newest year, or the newest quarter when
 * [quarterly], so a saved comparison opens on the newest numbers.
 */
data class ComparePick(val ticker: String, val quarterly: Boolean = false, val period: String? = null) {
    /** How a destination and the settings write it: "AAPL", "AAPL@Q", "AAPL@2024-FY", "AAPL@2026-Q2". Never change it. */
    val key: String
        get() = when {
            period != null -> "$ticker$MARK$period"
            quarterly -> "$ticker$MARK$NEWEST_QUARTER"
            else -> ticker
        }

    companion object {
        private const val MARK = "@"
        private const val NEWEST_QUARTER = "Q"

        /** A bare ticker, as every older version wrote it, is its newest year. */
        fun parse(raw: String): ComparePick? {
            val text = raw.trim().uppercase()
            val ticker = text.substringBefore(MARK).trim().ifEmpty { return null }
            val rest = text.substringAfter(MARK, "").trim()
            val period = ReportPeriod.parse(rest)
            return ComparePick(ticker, quarterly = period?.quarter != null || rest == NEWEST_QUARTER, period = period?.label)
        }

        /** The columns [raw] stands for: each once, years only or quarters only (as the first one), at most [max]. */
        fun list(raw: List<String>, max: Int = ResearchSettings.COMPARE_MAX): List<ComparePick> {
            val picks = raw.mapNotNull(::parse).distinct()
            return picks.filter { it.quarterly == picks.first().quarterly }.take(max)
        }
    }
}

/** The periods of one company that Compare has numbers for, newest first: "2025-FY", "2026-Q2". */
data class ComparePeriods(
    val years: List<String> = emptyList(),
    val quarters: List<String> = emptyList(),
    /** They could not be read. */
    val failed: Boolean = false,
    /** The years are there, but the SEC did not answer for the quarters ([CompanyFactsView.quartersUnread]). */
    val quartersUnread: Boolean = false,
) {
    fun of(quarterly: Boolean): List<String> = if (quarterly) quarters else years

    /** Nothing has to be asked for again. */
    val isComplete: Boolean get() = !failed && !quartersUnread

    /** Of years or of quarters: there is no list, and a new try can bring one. */
    fun isMissing(quarterly: Boolean): Boolean = failed || quarterly && quartersUnread

    companion object {
        /** As many as a new Deep Dive offers, so each of them also has the period a year before to compare with. */
        private const val YEARS = 6
        private const val QUARTERS = 8

        fun of(company: CompanyFactsView?): ComparePeriods = ComparePeriods(
            years = company?.history.orEmpty().map { it.period }.takeLast(YEARS).reversed(),
            quarters = company?.quarterHistory.orEmpty().map { it.period }.takeLast(QUARTERS).reversed(),
            quartersUnread = company?.quartersUnread == true,
        )
    }
}

/**
 * What the page that sets up Compare holds. The other kind's picks are kept in [others], so turning to quarters and
 * back to years loses nothing.
 */
data class CompareChoice(
    val quarterly: Boolean,
    val picks: List<ComparePick>,
    val others: List<ComparePick> = emptyList(),
) {
    val tickers: List<String> get() = picks.map { it.ticker }.distinct()

    fun of(ticker: String): List<ComparePick> = picks.filter { it.ticker == ticker }

    /** Whether [period] of [ticker] is picked; [newest] is the company's newest one, when known. */
    fun has(ticker: String, period: String, newest: String?): Boolean =
        of(ticker).any { (it.period ?: newest) == period }

    /** Ticks [ticker] on its newest period, or takes it out with all its periods. */
    fun toggle(ticker: String, max: Int): CompareChoice = when {
        ticker in tickers -> copy(picks = picks.filter { it.ticker != ticker })
        picks.size < max -> copy(picks = picks + ComparePick(ticker, quarterly))
        else -> this
    }

    /** Ticks or unticks one [period] of a company that is in; its last one stays, the company's own tick takes it out. */
    fun toggle(ticker: String, period: String, newest: String?, max: Int): CompareChoice {
        val own = of(ticker)
        val on = has(ticker, period, newest)
        if (own.isEmpty() || (on && own.size == 1) || (!on && picks.size >= max)) return this
        val kept = if (on) {
            own.filter { (it.period ?: newest) != period }
        } else {
            own + ComparePick(ticker, quarterly, period.takeIf { it != newest })
        }
        // Newest first, so a company's columns always stand in one order.
        val sorted = kept.sortedByDescending { ReportPeriod.parse(it.period)?.rank ?: Int.MAX_VALUE }
        return copy(picks = picks.map { it.ticker }.distinct().flatMap { if (it == ticker) sorted else of(it) })
    }

    /** The same companies by year or by quarter: on what was picked there before, else on the newest one. */
    fun by(quarters: Boolean, max: Int): CompareChoice {
        if (quarters == quarterly) return this
        val back = tickers.flatMap { t -> others.filter { it.ticker == t }.ifEmpty { listOf(ComparePick(t, quarters)) } }
        val fits = if (back.size <= max) back else tickers.map { ComparePick(it, quarters) }
        return CompareChoice(quarters, fits, others = picks)
    }

    companion object {
        fun start(keys: List<String>, max: Int): CompareChoice {
            val picks = ComparePick.list(keys, max)
            return CompareChoice(picks.firstOrNull()?.quarterly == true, picks)
        }
    }
}
