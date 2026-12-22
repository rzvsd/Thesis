package com.thesis.mobile.ui.shell

/** What the Setup screen shows while this phone has no session (`UiState.tokens` is null). */
sealed interface SetupState {
    /** Getting this phone its ID, or getting it back. */
    data object Working : SetupState

    /** It did not work; [message] says why. The screen offers Try again. */
    data class Failed(val message: String) : SetupState

    /** The person deleted their data. Nothing new is made until they ask to start again. */
    data object Deleted : SetupState
}
