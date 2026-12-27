package com.thesis.mobile.data

import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.model.RecoveryCode
import com.thesis.mobile.network.ProductApiException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException

/** Where the code lives on this phone ([SessionStore]). */
interface CodeStore {
    /** The code this phone made or was given; [isCodeLinked] says whether the server knows it. */
    fun loadCode(): String?
    fun isCodeLinked(): Boolean
    fun saveCode(code: String, linked: Boolean)
    fun clearCode()
}

/** The phone's own backup ([BlockStoreBackup]). Every call may throw. */
interface CodeBackup {
    suspend fun load(): String?
    suspend fun save(code: String)
    suspend fun delete()
}

/** The three server calls the identity needs (`ProductApiClient`). */
interface IdentityServer {
    suspend fun deviceSession(code: String, create: Boolean): AuthTokens
    suspend fun linkDevice(accessToken: String, code: String): AuthTokens
    suspend fun refresh(refreshToken: String): AuthTokens
}

/**
 * This phone's hidden ID: no accounts, no sign-up (DECISIONS D8). The [RecoveryCode] is the ID's only key, so the
 * rules here protect it: it is saved on the phone before the server hears of it, and a different code already in the
 * phone's backup is never replaced unless the person typed the new one ([use]).
 */
class DeviceIdentity(
    private val store: CodeStore,
    private val backup: CodeBackup,
    private val server: IdentityServer,
    private val newCode: () -> String = { RecoveryCode.generate() },
) {
    /** The code to show in You: only once the server knows it, as before that it opens nothing. */
    val code: String? get() = store.loadCode()?.takeIf { store.isCodeLinked() }

    /** An email account from an older version of the app is still waiting to become this phone's ID. */
    val needsLink: Boolean get() = code == null

    /** Another code that the last [backUp] found in the phone's backup: the key to what was here before. */
    var earlierCode: String? = null
        private set

    /**
     * A session for a phone that has none: its own code, else the one in its backup, else a new one. [onGone] runs when
     * the data behind its own code was deleted from another phone: that code is not used again.
     */
    suspend fun signIn(onGone: suspend () -> Unit = {}): AuthTokens {
        code?.let { known ->
            open(known)?.let { return it }
            forget()
            onGone()
        }
        val code = store.loadCode() ?: (backedUpCode() ?: newCode()).also { store.saveCode(it, linked = false) }
        val tokens = server.deviceSession(code, create = true)
        store.saveCode(code, linked = true)
        return tokens
    }

    /**
     * Turns the signed-in email account behind [tokens] into this phone's ID: same data, no email. The code is saved
     * first, so an answer lost on the way is picked up next time (the server then says the code is in use).
     */
    suspend fun linkOldAccount(tokens: AuthTokens): AuthTokens {
        val code = store.loadCode() ?: newCode().also { store.saveCode(it, linked = false) }
        val linked = try {
            server.linkDevice(tokens.accessToken, code)
        } catch (error: ProductApiException) {
            if (error.errorCode != CODE_IN_USE) throw error
            server.deviceSession(code, create = false)
        }
        store.saveCode(code, linked = true)
        return linked
    }

    /**
     * New tokens for an expired session, or null when the ID is gone (its data was deleted from another phone).
     * Any other failure (no connection, a busy server) is thrown: the session stays, to be tried again later.
     */
    suspend fun renew(tokens: AuthTokens): AuthTokens? {
        try {
            return server.refresh(tokens.refreshToken)
        } catch (error: ProductApiException) {
            if (error.code != HTTP_UNAUTHORIZED) throw error
        }
        val code = store.loadCode() ?: return null
        open(code)?.let { return it }
        // "Your recovery code stops working": a new start under it would be open to whoever else has it.
        forget()
        return null
    }

    /** The session behind [code], or null when the server does not know it (any more). */
    private suspend fun open(code: String): AuthTokens? = try {
        server.deviceSession(code, create = false).also { store.saveCode(code, linked = true) }
    } catch (error: ProductApiException) {
        if (error.errorCode != CODE_UNKNOWN) throw error
        null
    }

    /** Asked twice: Google can be slow right after an install, and a miss here opens an empty app. */
    private suspend fun backedUpCode(): String? = attempt { backup.load() }.getOrElse { attempt { backup.load() }.getOrNull() }

    /**
     * Opens the data behind a code from another phone. Nothing on this phone changes when it does not work.
     * The caller saves the tokens at once, then calls [backUp] with `replace`.
     */
    suspend fun use(code: String): AuthTokens {
        val tokens = server.deviceSession(code, create = false)
        store.saveCode(code, linked = true)
        return tokens
    }

    /**
     * Puts the code in the phone's backup and says whether it is there. A different code already in it stays unless
     * [replace]: it may be the only copy of the key to someone's notes.
     */
    suspend fun backUp(replace: Boolean = false): Boolean {
        val code = code ?: return false
        return attempt {
            val held = backup.load()
            if (held != code && (held == null || replace)) backup.save(code)
            earlierCode = held?.takeIf { it != code && !replace }
            held == null || held == code || replace
        }.getOrDefault(false)
    }

    /** After "Delete my data": the code opens nothing any more, so neither the phone nor its backup keeps it. */
    suspend fun forget() {
        val code = store.loadCode()
        store.clearCode()
        attempt { if (backup.load() == code) backup.delete() }
    }

    /** [block]'s result, a timeout counted as a failure; a cancelled caller is still cancelled. */
    private suspend fun <T> attempt(block: suspend () -> T): Result<T> = try {
        Result.success(block())
    } catch (error: TimeoutCancellationException) {
        Result.failure(error)
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Result.failure(error)
    }

    private companion object {
        const val HTTP_UNAUTHORIZED = 401
        const val CODE_UNKNOWN = "recovery_code_unknown"
        const val CODE_IN_USE = "recovery_code_in_use"
    }
}
