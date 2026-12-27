package com.thesis.mobile.ui.shell

import com.thesis.mobile.network.ProductApiException

/** What the Setup screen shows while this phone has no session (`UiState.tokens` is null). */
sealed interface SetupState {
    /** Getting this phone its ID, or getting it back. */
    data object Working : SetupState

    /** It did not work; [message] says why. The screen offers Try again. */
    data class Failed(val message: String) : SetupState

    /** The person deleted their data. Nothing new is made until they ask to start again. */
    data object Deleted : SetupState
}

private val SetupRetryMs = listOf(60_000L, 300_000L, 900_000L)

/**
 * How long Setup waits before it tries again by itself after [error], or null when only the person does: too many phones
 * of one network started at once, which passes. [tries] have been made so far; the waits grow, so they do not all return together.
 */
fun setupRetryWait(error: Throwable, tries: Int): Long? =
    if ((error as? ProductApiException)?.code == 429) SetupRetryMs[tries.coerceIn(0, SetupRetryMs.lastIndex)] else null
