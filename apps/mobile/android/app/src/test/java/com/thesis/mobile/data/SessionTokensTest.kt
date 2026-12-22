package com.thesis.mobile.data

import com.thesis.mobile.model.AuthTokens
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The code and the session on the phone always belong to the same ID, whatever arrives late. */
class SessionTokensTest {
    private val answer = CompletableDeferred<AuthTokens>()
    private var refreshes = 0
    private var held: AuthTokens? = tokens("old")
    private var code: String? = "OLD"

    private val identity = DeviceIdentity(
        store = object : CodeStore {
            override fun loadCode() = code
            override fun isCodeLinked() = true
            override fun saveCode(code: String, linked: Boolean) {
                this@SessionTokensTest.code = code
            }
            override fun clearCode() {
                code = null
            }
        },
        backup = object : CodeBackup {
            override suspend fun load(): String? = null
            override suspend fun save(code: String) = Unit
            override suspend fun delete() = Unit
        },
        server = object : IdentityServer {
            override suspend fun deviceSession(code: String, create: Boolean) = tokens(code)
            override suspend fun linkDevice(accessToken: String, code: String) = tokens(code)
            override suspend fun refresh(refreshToken: String): AuthTokens {
                refreshes++
                return answer.await()
            }
        },
    )
    private val session = SessionTokens(identity, held = { held }, keep = { held = it })

    @Test
    fun `a slow renewal of the old ID never replaces the session of a restored one`() = runBlocking {
        val renewal = async { session.renew(tokens("old")) }
        yield()
        val switch = async { session.switchTo("OTHER") {} }
        yield()
        answer.complete(tokens("old-renewed"))
        renewal.await()
        switch.await()
        assertEquals("OTHER", code)
        assertEquals(tokens("OTHER"), held)
    }

    @Test
    fun `loads of the old ID stop before a waiting renewal goes on`() = runBlocking {
        var stopped = false
        session.switchTo("OTHER") { stopped = true }
        assertTrue(stopped)
        assertTrue("the new session is there to use", session.renew(tokens("old")))
        assertEquals(0, refreshes)
    }

    @Test
    fun `screens that expire together renew once`() = runBlocking {
        val all = List(3) { async { session.renew(tokens("old")) } }
        yield()
        answer.complete(tokens("renewed"))
        assertTrue(all.all { it.await() })
        assertEquals(1, refreshes)
        assertEquals(tokens("renewed"), held)
    }

    @Test
    fun `deleted data does not come back with a late renewal`() = runBlocking {
        val renewal = async { session.renew(tokens("old")) }
        yield()
        held = null
        answer.complete(tokens("renewed"))
        assertFalse(renewal.await())
        assertEquals(null, held)
    }

    private fun tokens(name: String) = AuthTokens("$name-access", "$name-refresh", "2027-01-01T00:00:00Z", "2027-02-01T00:00:00Z")
}
