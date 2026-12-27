package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.copy.Words

/** A note on this phone that the server will never take, on the page of [name]. [tooLong]: that is why; else its page is gone. */
data class RefusedNote(val key: String, val name: String, val text: String, val tooLong: Boolean)

/** Why this phone does not change to another recovery code now: [message], and the [notes] that would be lost by it. */
data class CodeStop(val message: String, val notes: List<RefusedNote> = emptyList())

/**
 * Asked after every waiting note was tried once more; null to go on. A note that only waits for a connection stops the
 * change until it is saved. One the server will never take does so until the person has seen its text ([shown]).
 */
fun codeStop(unsent: Collection<UnsentNote>, refused: Map<String, Throwable>, shown: List<RefusedNote>): CodeStop? {
    val (never, waiting) = unsent.partition { it.key in refused }
    if (waiting.isNotEmpty()) return CodeStop(OfflineCopy.codeNotesWaiting(waiting.map { it.name }.distinct().joinToString()))
    val notes = never.map { RefusedNote(it.key, it.name, it.text, tooLong = refused[it.key] is NoteTooLong) }
    return if (shown.containsAll(notes)) null else CodeStop(OfflineCopy.codeNotesRefused(notes.size), notes)
}

private val UnsentNote.name: String get() = ticker ?: Words.DEEP_DIVE
