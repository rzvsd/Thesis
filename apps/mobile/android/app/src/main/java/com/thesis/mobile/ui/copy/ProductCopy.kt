package com.thesis.mobile.ui.copy

/**
 * Consumer-facing product claims. Keep every value true for the live product:
 * change it here when coverage or limits change.
 */
object ProductCopy {
    /** What the app covers, said the same way everywhere: any company that sends its reports to the US regulator. */
    const val coverage = "US companies"
    const val deepDiveTagline = "Evidence-backed research on $coverage"

    /** How many companies one person can follow. The server profile value wins once it is loaded. */
    const val watchlistLimit = 50
}
