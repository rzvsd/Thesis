package com.thesis.mobile.security

/** When the app went to the background, by the phone's clock and by the time since the phone started. */
data class LeftAt(val clockMs: Long, val sinceBootMs: Long)

/** What the phone remembers for the app lock (`SessionStore`). */
interface AppLockMemory {
    /** A question was asked and not answered yet. */
    var isAppLocked: Boolean
    /** Null when the app was never left, or was unlocked since. */
    var appLeftAt: LeftAt?
}

/**
 * When Thesis asks for the fingerprint: after five minutes away, and from then on every time it opens until an unlock
 * works. Closing the question is not using the app, so it does not start the five minutes again.
 */
class AppLock(private val memory: AppLockMemory, private val now: () -> LeftAt) {
    /** Whether to ask now. A yes keeps the app locked until [unlocked]. */
    fun mustAsk(): Boolean {
        if (!memory.isAppLocked && awayTooLong()) memory.isAppLocked = true
        return memory.isAppLocked
    }

    fun unlocked() {
        memory.isAppLocked = false
        memory.appLeftAt = null
    }

    /** The app went to the background. */
    fun left() {
        if (!memory.isAppLocked) memory.appLeftAt = now()
    }

    /** Either clock says five minutes, or one runs backwards: the clock was set back, or the phone was started again. */
    private fun awayTooLong(): Boolean {
        val left = memory.appLeftAt ?: return false
        val now = now()
        return listOf(now.clockMs - left.clockMs, now.sinceBootMs - left.sinceBootMs).any { it !in 0 until THRESHOLD_MS }
    }

    companion object {
        const val THRESHOLD_MS: Long = 5 * 60 * 1000L
    }
}
