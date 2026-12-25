package com.thesis.mobile.ui.copy

/**
 * Empty and error state copy of the screens that used the old empty-state family (EmptyStateView.kt, retired in
 * the PR-1 integration). The screens now call the kit's `EmptyState` / `ErrorState` (section 3 #25, #26) with these
 * strings; each screen WP may move its entries into its own copy file in PR-3. Typographic apostrophes (U+2019).
 */
object StateCopy {
    /** No connection. */
    const val OFFLINE_TITLE = "You’re offline"
    const val OFFLINE_CAUSE = "You can still read the Deep Dives you opened before. New data comes in when you are online again."

    /** A Deep Dive failed to open or build. */
    val deepDiveUnavailable: String = KitCopy.couldNotLoad("this Deep Dive")
}
