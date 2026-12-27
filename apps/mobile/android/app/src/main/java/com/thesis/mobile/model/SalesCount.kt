package com.thesis.mobile.model

/*
 * A company sometimes counts its past sales anew, for example without a part it split off: Honeywell's Q3 2025 is $10.4B in
 * its own report and $4.9B in the one a year later. Two periods can only be held against each other when both are counted
 * the same way (docs/rebuild/contract.md, `recounted_since`).
 */

/** Both hold the sales counted the same way, so growth from one to the other is real. */
fun FinancialHistoryRowView.countsLike(other: FinancialHistoryRowView): Boolean = recountedSince == other.recountedSince

/**
 * Whether the sales of [row] may come from a later report that counted them anew, while its cash flow is still the one of
 * the period's own report: a share of the two would be wrong. [this] are the periods of one company. Nothing says it
 * outright, so it is read from the periods around it: one just after, or anywhere before, a period still counted the older way.
 */
fun List<FinancialHistoryRowView>.isRecounted(row: FinancialHistoryRowView): Boolean {
    val like = filter { (it.fiscalQuarter == null) == (row.fiscalQuarter == null) }
    // The newest one stands as its own report counts it.
    if (like.none { it.rank > row.rank }) return false
    val reach = if (row.fiscalQuarter == null) YEARS_COUNTED_ANEW * QUARTERS else QUARTERS_COUNTED_ANEW
    return like.any { it.recountedSince > row.recountedSince && row.rank - it.rank < reach }
}

private const val QUARTERS = 4

/** A report gives the quarters of its own year and of the year before, and the sales of three years. */
private const val QUARTERS_COUNTED_ANEW = 2 * QUARTERS
private const val YEARS_COUNTED_ANEW = 3

private val FinancialHistoryRowView.rank: Int get() = ReportPeriod(fiscalYear, fiscalQuarter).rank
