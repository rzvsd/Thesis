package com.thesis.mobile.ui.shell

import kotlinx.coroutines.delay

private const val PATIENT_TRIES = 360 // half an hour at 5 s
private const val PATIENT_PAUSE_MS = 5_000L

/**
 * [call]'s answer. A failure that ends by itself ([isPassing]) is no answer: it is asked again after a pause, so one
 * moment without a connection does not end the wait for a Deep Dive that is still being made.
 */
suspend fun <T> untilAnswered(
    tries: Int = PATIENT_TRIES,
    pause: suspend () -> Unit = { delay(PATIENT_PAUSE_MS) },
    call: suspend () -> T,
): T {
    repeat(tries - 1) {
        try {
            return call()
        } catch (error: Exception) {
            if (!isPassing(error)) throw error
        }
        pause()
    }
    return call()
}
