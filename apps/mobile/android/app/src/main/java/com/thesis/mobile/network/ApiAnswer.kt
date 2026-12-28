package com.thesis.mobile.network

import com.thesis.mobile.ui.copy.AppMessages
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Reads the body of an answer. A wifi login page, a gateway's web page or half an answer is a [ProductApiException]
 * with the status and plain words, never the parser's own message.
 */
object ApiAnswer {
    const val UNREADABLE = "unreadable_answer"

    fun json(status: Int, raw: String): JSONObject {
        if (status !in 200..299) throw failure(status, raw)
        if (raw.isBlank()) return JSONObject()
        return read(status) { JSONObject(raw) }
    }

    fun array(status: Int, raw: String): JSONArray {
        if (status !in 200..299) throw failure(status, raw)
        if (raw.isBlank()) return JSONArray()
        return read(status) { JSONArray(raw) }
    }

    /** What the server said went wrong; only its own sentence is shown, never a code. */
    fun failure(status: Int, raw: String): ProductApiException {
        val payload = try {
            if (raw.isBlank()) JSONObject() else JSONObject(raw)
        } catch (_: JSONException) {
            return ProductApiException(status, AppMessages.UNEXPECTED, UNREADABLE)
        }
        fun text(key: String) = payload.optString(key, "").ifBlank { null }
        return ProductApiException(status, text("error_message") ?: AppMessages.UNEXPECTED, text("error"), text("feature"), text("product"))
    }

    private fun <T> read(status: Int, parse: () -> T): T = try {
        parse()
    } catch (_: JSONException) {
        throw ProductApiException(status, AppMessages.UNEXPECTED, UNREADABLE)
    }
}
