package com.thesis.mobile.network

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * The update switch (docs/rebuild/DECISIONS.md D15). Every call carries this app's version number in [HEADER]. When
 * the server answers [STATUS_UPDATE_REQUIRED], this version is too old for it: [updateRequired] turns true and the app
 * shows the update page (`UpdateScreen`) instead of its tabs.
 *
 * One switch for the whole process, because the server decides it for the app and not for one screen. While the
 * update page shows, the app asks the server again each time it comes back to the screen
 * (`MainViewModel.onAppShown`), so a limit that was lifted lets the person in again.
 */
object AppVersionGate {
    /** Must not start with `x-thesis-`: the front door drops those headers from visitors. */
    const val HEADER = "X-App-Version"
    const val STATUS_UPDATE_REQUIRED = 426

    private val required = MutableStateFlow(false)
    val updateRequired: StateFlow<Boolean> = required

    /**
     * Reads the status of an answer from the server. 426 asks for an update. A call that worked means the server takes
     * this version (again), so a limit that was set by mistake clears itself. Any other failure says nothing.
     */
    fun onStatus(status: Int) {
        when {
            status == STATUS_UPDATE_REQUIRED -> required.value = true
            status in 200..299 -> required.value = false
        }
    }
}
