package com.thesis.mobile.ui.copy

/**
 * Consumer-facing product claims. Keep every value true for the live product:
 * change it here when coverage or limits change.
 */
object ProductCopy {
    /** Live Deep Dive coverage. */
    const val coverage = "S&P 500 companies"
    const val deepDiveTagline = "Evidence-backed research on $coverage"

    /** How many names one person can follow. The server profile value wins once it is loaded. */
    const val watchlistLimit = 50
}
