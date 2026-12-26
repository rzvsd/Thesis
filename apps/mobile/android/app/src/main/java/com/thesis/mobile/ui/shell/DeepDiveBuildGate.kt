package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.navigation.Destination

/**
 * What a request to build a Deep Dive should do. The app follows one build at a time: `MainViewModel` polls a
 * single job, and the `DeepDiveRunning` entry reads one shared build state. So while a build runs, a second
 * request (a double tap during the push, a Run on another tab after backing out of the running screen, a
 * research link, a Retry) shows the running build instead of starting another.
 */
sealed interface DeepDiveStartDecision {
    /** Nothing is building: start [dive] and show its running entry. */
    data class Start(val dive: DeepDiveKey) : DeepDiveStartDecision

    /**
     * A build is running: show the entry of [running]. [replaceTop] when the screen shows the choice of a period, or a
     * `DeepDiveRunning` entry for another Deep Dive (a failed one), which it replaces; otherwise its entry is pushed,
     * unless it is already on screen ([alreadyShowing]). [message] is set when the request was for another company or
     * another period, to say why that one did not start.
     */
    data class ShowRunning(
        val running: DeepDiveKey,
        val alreadyShowing: Boolean,
        val replaceTop: Boolean,
        val message: String?
    ) : DeepDiveStartDecision
}

/**
 * Decides what a request to build [requested] does, given the build state and [top], the entry on screen in the
 * tab layer (modals are closed before a build is shown). Pure, so `DeepDiveBuildGateTest` covers it.
 */
fun decideDeepDiveStart(
    requested: DeepDiveKey,
    isRunning: Boolean,
    running: DeepDiveKey?,
    top: Destination
): DeepDiveStartDecision {
    if (!isRunning) return DeepDiveStartDecision.Start(requested)
    val current = running ?: requested
    val alreadyShowing = (top as? Destination.DeepDiveRunning)?.dive == current
    return DeepDiveStartDecision.ShowRunning(
        running = current,
        alreadyShowing = alreadyShowing,
        replaceTop = !alreadyShowing && (top is Destination.DeepDiveRunning || top is Destination.DeepDivePick),
        message = if (current == requested) null else stillBuildingMessage(current, requested)
    )
}

internal fun stillBuildingMessage(running: DeepDiveKey, requested: DeepDiveKey): String =
    "The ${running.name} Deep Dive is still being written. Start ${requested.name} when it is ready."
