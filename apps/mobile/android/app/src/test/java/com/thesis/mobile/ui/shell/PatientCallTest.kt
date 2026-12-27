package com.thesis.mobile.ui.shell

import com.thesis.mobile.network.ProductApiException
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

class PatientCallTest {
    @Test
    fun `a moment without a connection does not end the wait`() = runBlocking {
        val answers = ArrayDeque<() -> String>(listOf({ throw IOException() }, { throw ProductApiException(503, "Busy") }, { "queued" }))
        var pauses = 0
        assertEquals("queued", untilAnswered(pause = { pauses++ }) { answers.removeFirst()() })
        assertEquals(2, pauses)
    }

    @Test
    fun `a real answer or an endless silence is a failure`() = runBlocking {
        var calls = 0
        try {
            untilAnswered(pause = {}) { calls++; throw ProductApiException(404, "No such job") }
            fail()
        } catch (_: ProductApiException) {
        }
        assertEquals(1, calls)
        try {
            untilAnswered(tries = 4, pause = {}) { calls++; throw IOException() }
            fail()
        } catch (_: IOException) {
        }
        assertEquals(5, calls)
    }

    @Test
    fun `setup tries again by itself only when too many phones started at once`() {
        assertEquals(60_000L, setupRetryWait(ProductApiException(429, "Too many"), 0))
        assertEquals(900_000L, setupRetryWait(ProductApiException(429, "Too many"), 9))
        assertNull(setupRetryWait(IOException(), 0))
    }
}
