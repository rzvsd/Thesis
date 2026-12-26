package com.thesis.mobile.ui.screens

import androidx.compose.foundation.lazy.LazyListState

/** The share of the list above the bottom of the screen, by its items; 1 at its end, 0 before it is laid out. */
internal fun LazyListState.readShare(): Float {
    val info = layoutInfo
    val last = info.visibleItemsInfo.lastOrNull() ?: return 0f
    return if (canScrollForward) last.index.toFloat() / info.totalItemsCount else 1f
}
