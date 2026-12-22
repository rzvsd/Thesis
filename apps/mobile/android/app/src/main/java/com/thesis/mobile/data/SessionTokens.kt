package com.thesis.mobile.data

import com.thesis.mobile.model.AuthTokens
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Everything that replaces the session's tokens, one at a time. Without the lock a renewal still on its way for the
 * old ID could finish after a recovery code opened another one, and leave the phone with the new code but the old
 * ID's session. [held] reads the tokens in use, [keep] saves and publishes new ones.
 */
class SessionTokens(
    private val identity: DeviceIdentity,
    private val held: () -> AuthTokens?,
    private val keep: (AuthTokens) -> Unit,
) {
    private val lock = Mutex()

    /**
     * Renews [expired]; false when there is no session to renew. Screens load in parallel and their tokens expire
     * together: one renews, the others wait and use its result. NonCancellable: refresh tokens rotate, so a renewal
     * that started must finish and save the new tokens even if the screen that asked for it is gone.
     */
    suspend fun renew(expired: AuthTokens): Boolean = withContext(NonCancellable) {
        lock.withLock {
            val current = held() ?: return@withLock false
            if (current != expired) return@withLock true
            val renewed = identity.renew(current) ?: return@withLock false
            // "Delete my data" ended the session meanwhile: it must not come back.
            if (held() != current) return@withLock held() != null
            keep(renewed)
            true
        }
    }

    /**
     * Opens the data behind another phone's [code]. [onSwitched] runs before any waiting renewal goes on: it stops the
     * loads that belong to the old ID.
     */
    suspend fun switchTo(code: String, onSwitched: () -> Unit): AuthTokens = lock.withLock {
        val tokens = identity.use(code)
        // With the code, at once: a phone that stops here must not wake with the code of one ID and the session of
        // the other.
        keep(tokens)
        onSwitched()
        tokens
    }
}
