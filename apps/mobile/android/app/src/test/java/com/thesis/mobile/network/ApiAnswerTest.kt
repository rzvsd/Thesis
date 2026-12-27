package com.thesis.mobile.network

import com.thesis.mobile.ui.RefreshFailure
import com.thesis.mobile.ui.copy.AppMessages
import java.io.IOException
import org.json.JSONException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class ApiAnswerTest {
    private fun refused(block: () -> Unit): ProductApiException {
        try {
            block()
        } catch (error: ProductApiException) {
            return error
        }
        fail("expected a failure")
        throw IllegalStateException()
    }

    @Test
    fun `a wifi page or half an answer never shows the parser's words`() {
        for ((status, raw) in listOf(200 to "<html>Log in</html>", 502 to "<html>Bad gateway</html>", 200 to "{\"data\": \"hal")) {
            val error = refused { ApiAnswer.json(status, raw) }
            assertEquals(status, error.code)
            assertEquals(AppMessages.UNEXPECTED, error.message)
            assertTrue(error.isUnreadable)
        }
        assertTrue(refused { ApiAnswer.array(200, "<html>") }.isUnreadable)
    }

    @Test
    fun `the server's own sentence and code come through, a bare code is not shown`() {
        val error = refused { ApiAnswer.json(409, """{"error":"note_changed","error_message":"Changed on another phone."}""") }
        assertEquals("note_changed", error.errorCode)
        assertEquals("Changed on another phone.", error.message)
        assertFalse(error.isUnreadable)
        assertEquals(AppMessages.UNEXPECTED, refused { ApiAnswer.array(500, """{"error":"internal_error"}""") }.message)
        assertEquals(0, ApiAnswer.json(204, "").length())
    }

    @Test
    fun `any other error is told in plain words`() {
        assertEquals(AppMessages.UNEXPECTED, RefreshFailure.messageFor(JSONException("Value <html> of type String")))
        assertEquals(AppMessages.NO_CONNECTION, RefreshFailure.messageFor(IOException("timeout")))
    }
}
