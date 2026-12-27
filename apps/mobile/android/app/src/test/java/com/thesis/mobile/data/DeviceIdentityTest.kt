package com.thesis.mobile.data

import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.network.ProductApiException
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** What happens to the one key to someone's names and notes, in every order things can go wrong. */
class DeviceIdentityTest {
    private val store = FakeStore()
    private val backup = FakeBackup()
    private val server = FakeServer()
    private val identity = DeviceIdentity(store, backup, server, newCode = { "NEW" })
    private val old = tokens("old")

    @Test
    fun `a new phone makes a code, tells the server and backs it up`() = runBlocking {
        assertEquals(tokens("NEW"), identity.signIn())
        assertEquals("NEW", identity.code)
        assertTrue(identity.backUp())
        assertEquals("NEW", backup.held)
    }

    @Test
    fun `a reinstalled phone takes its code from the backup`() = runBlocking {
        backup.held = "KEPT"
        assertEquals(tokens("KEPT"), identity.signIn())
        assertEquals("KEPT", identity.code)
    }

    @Test
    fun `an unreadable backup never loses the code it may hold`() = runBlocking {
        backup.held = "KEPT"
        backup.readable = false
        identity.signIn()
        backup.readable = true
        assertFalse(identity.backUp())
        assertEquals("KEPT", backup.held)
    }

    @Test
    fun `without a connection the same code is used on the next try`() = runBlocking {
        server.offline = true
        expect<IOException> { identity.signIn() }
        assertNull("not shown before the server knows it", identity.code)
        assertEquals("NEW", store.code)
        server.offline = false
        assertEquals(tokens("NEW"), identity.signIn())
        assertEquals(setOf("NEW"), server.known)
    }

    @Test
    fun `an old account becomes the phone's ID`() = runBlocking {
        assertTrue(identity.needsLink)
        assertEquals(tokens("NEW"), identity.linkOldAccount(old))
        assertFalse(identity.needsLink)
    }

    @Test
    fun `an old account whose link answer was lost is opened by its code`() = runBlocking {
        store.saveCode("NEW", linked = false)
        server.known += "NEW"
        assertEquals(tokens("NEW"), identity.linkOldAccount(old))
        assertEquals("NEW", identity.code)
    }

    @Test
    fun `an ended session is renewed with the code`() = runBlocking {
        store.saveCode("MINE", linked = true)
        server.known += "MINE"
        server.refreshAnswer = { throw ProductApiException(401, "Invalid token") }
        assertEquals(tokens("MINE"), identity.renew(old))
    }

    @Test
    fun `no connection or a busy server is not an ended session`() = runBlocking {
        store.saveCode("MINE", linked = true)
        server.refreshAnswer = { throw IOException("offline") }
        expect<IOException> { identity.renew(old) }
        server.refreshAnswer = { throw ProductApiException(503, "Busy") }
        expect<ProductApiException> { identity.renew(old) }
        assertEquals("MINE", identity.code)
    }

    @Test
    fun `an ID deleted from another phone cannot be renewed`() = runBlocking {
        store.saveCode("MINE", linked = true)
        server.refreshAnswer = { throw ProductApiException(401, "Invalid token") }
        assertNull(identity.renew(old))
    }

    @Test
    fun `a 404 that is not about the code is an error, not a deleted ID`() = runBlocking {
        store.saveCode("MINE", linked = true)
        server.refreshAnswer = { throw ProductApiException(401, "Invalid token") }
        server.deviceError = ProductApiException(404, "Not found", "not_found")
        expect<ProductApiException> { identity.renew(old) }
        assertEquals("MINE", identity.code)
    }

    @Test
    fun `a typed code replaces this phone's code and its backup`() = runBlocking {
        store.saveCode("MINE", linked = true)
        backup.held = "MINE"
        server.known += "OTHER"
        assertEquals(tokens("OTHER"), identity.use("OTHER"))
        assertTrue(identity.backUp(replace = true))
        assertEquals("OTHER", identity.code)
        assertEquals("OTHER", backup.held)
    }

    @Test
    fun `an unknown typed code changes nothing`() = runBlocking {
        store.saveCode("MINE", linked = true)
        backup.held = "MINE"
        expect<ProductApiException> { identity.use("WRONG") }
        assertEquals("MINE", identity.code)
        assertEquals("MINE", backup.held)
        assertFalse("WRONG" in server.known)
    }

    @Test
    fun `deleting the data removes the code here and in the backup, never another phone's`() = runBlocking {
        store.saveCode("MINE", linked = true)
        backup.held = "MINE"
        identity.forget()
        assertNull(store.code)
        assertNull(backup.held)

        store.saveCode("MINE", linked = true)
        backup.held = "OTHER"
        identity.forget()
        assertEquals("OTHER", backup.held)
    }

    @Test
    fun `a backup that is slow once is asked again before a new code is made`() = runBlocking {
        backup.held = "KEPT"
        backup.failures = 1
        assertEquals(tokens("KEPT"), identity.signIn())
    }

    @Test
    fun `an earlier code found later in the backup is known, and gone once the person chose`() = runBlocking {
        backup.held = "KEPT"
        backup.failures = 2
        identity.signIn()
        assertFalse(identity.backUp())
        assertEquals("KEPT", identity.earlierCode)
        server.known += "KEPT"
        identity.use("KEPT")
        assertTrue(identity.backUp(replace = true))
        assertNull(identity.earlierCode)
    }

    @Test
    fun `after a delete on another phone the old code is not used again`() = runBlocking {
        store.saveCode("MINE", linked = true)
        backup.held = "MINE"
        server.refreshAnswer = { throw ProductApiException(401, "Invalid token") }
        assertNull(identity.renew(old))
        assertEquals(tokens("NEW"), identity.signIn())
        assertFalse("MINE" in server.known)
    }

    @Test
    fun `a phone without a session does not revive a deleted code either`() = runBlocking {
        store.saveCode("MINE", linked = true)
        var gone = 0
        assertEquals(tokens("NEW"), identity.signIn { gone++ })
        assertEquals(1, gone)
        assertFalse("MINE" in server.known)
    }

    private inline fun <reified E : Throwable> expect(block: () -> Unit) {
        try {
            block()
        } catch (error: Throwable) {
            assertTrue("$error", error is E)
            return
        }
        fail("Expected ${E::class.java.simpleName}")
    }

    private class FakeStore : CodeStore {
        var code: String? = null
        private var linked = false
        override fun loadCode() = code
        override fun isCodeLinked() = linked
        override fun saveCode(code: String, linked: Boolean) {
            this.code = code
            this.linked = linked
        }
        override fun clearCode() {
            code = null
            linked = false
        }
    }

    private class FakeBackup : CodeBackup {
        var held: String? = null
        var readable = true
        /** So many reads still fail. */
        var failures = 0
        override suspend fun load(): String? =
            if (readable && failures-- <= 0) held else throw IOException("no Play services")
        override suspend fun save(code: String) {
            held = code
        }
        override suspend fun delete() {
            held = null
        }
    }

    private class FakeServer : IdentityServer {
        val known = mutableSetOf<String>()
        var offline = false
        var deviceError: ProductApiException? = null
        var refreshAnswer: () -> AuthTokens = { tokens("refreshed") }

        override suspend fun deviceSession(code: String, create: Boolean): AuthTokens {
            if (offline) throw IOException("offline")
            deviceError?.let { throw it }
            if (code !in known && !create) throw ProductApiException(404, "Unknown code", "recovery_code_unknown")
            known += code
            return tokens(code)
        }

        override suspend fun linkDevice(accessToken: String, code: String): AuthTokens {
            if (!known.add(code)) throw ProductApiException(409, "In use", "recovery_code_in_use")
            return tokens(code)
        }

        override suspend fun refresh(refreshToken: String) = refreshAnswer()
    }

    private companion object {
        fun tokens(name: String) = AuthTokens("$name-access", "$name-refresh", "2027-01-01T00:00:00Z", "2027-02-01T00:00:00Z")
    }
}
