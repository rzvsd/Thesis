package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.parseInstantMs
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

/** A note as the server holds it. [updatedAt] is kept exactly as the server wrote it; null when there never was a note. */
data class ServerNote(val text: String, val updatedAt: String?)

/**
 * Words the person wrote that the server does not have yet, by [key] (a report's id, or a `companyNoteKey`).
 * [base] is the `updated_at` of the note they were written over; [baseKnown] is false when that note was never read, so
 * nothing is known about what they would replace. [sent] is the text of the last try, whose answer may have been lost.
 * [baseText] is how that note read; null when it was never read, or the words wait since an older version of the app.
 */
data class UnsentNote(
    val key: String,
    val ticker: String?,
    val text: String,
    val base: String?,
    val baseKnown: Boolean,
    val sent: String? = null,
    val baseText: String? = null,
) {
    fun toJson(): String = JSONObject()
        .put("key", key).put("text", text).put("base_known", baseKnown)
        .putOpt("ticker", ticker).putOpt("base", base).putOpt("sent", sent).putOpt("base_text", baseText)
        .toString()

    companion object {
        fun fromJson(raw: String): UnsentNote? = runCatching {
            val o = JSONObject(raw)
            fun text(name: String) = if (o.isNull(name)) null else o.getString(name)
            UnsentNote(
                o.getString("key"), text("ticker"), o.getString("text"), text("base"), o.getBoolean("base_known"),
                text("sent"), text("base_text")
            )
        }.getOrNull()
    }
}

/** Where unsent notes live on this phone (`offline/UnsentNotesStore`). */
interface NoteShelf {
    fun load(): List<UnsentNote>
    fun put(note: UnsentNote)
    fun remove(key: String)
    fun clear()
}

/** The note is longer than the server takes. It stays on the phone until it is shorter. */
class NoteTooLong : Exception()

/**
 * Keeps every word of a note until the server has it. A text is written to the phone first ([keep]) and leaves it only
 * when the server has answered for exactly that text, so a lost connection, a closed app or a slow answer never loses
 * it, and [unsent] always says what is not saved. A note that was changed on another phone meanwhile is not replaced:
 * both texts are put together ([combineNotes]).
 *
 * Everything runs on [scope]'s one thread (the ViewModel's); a save goes on when the page that asked for it is gone.
 */
class NoteKeeper(
    private val scope: CoroutineScope,
    private val shelf: NoteShelf,
    private val read: suspend (key: String) -> ServerNote?,
    /** Saves the text over the note of `base`; the server answers 409 `note_changed` when it holds a newer one. */
    private val write: suspend (key: String, text: String, base: String?) -> ServerNote,
    /** What waits on this phone changed. */
    private val onChange: () -> Unit,
    /** The server now holds this note. */
    private val onSaved: suspend (key: String, ticker: String?, note: ServerNote) -> Unit,
    /** The note reads [text] now, because another phone changed it. [joined]: the person's own words are in it too. */
    private val onReplaced: (key: String, text: String, joined: Boolean) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
    /** [readAgain] found the note changed. */
    private val onRead: suspend (key: String, note: ServerNote) -> Unit = { _, _ -> },
) {
    /** A note that read [own] here until another phone's words made it [text]. */
    private class Merged(val own: String, val text: String, val until: Long)


    /** What one ID holds. Another ID gets a new one, so an answer still on its way for the old one lands nowhere. */
    private class Held(notes: List<UnsentNote>) {
        val unsent = LinkedHashMap<String, UnsentNote>().apply { notes.forEach { put(it.key, it) } }
        /** The server's note as this phone last had it. */
        val seen = mutableMapOf<String, ServerNote>()
        /** When the server last told about it, in this run of the app and with no failed save since. */
        val heardAt = mutableMapOf<String, Long>()
        val locks = mutableMapOf<String, Mutex>()
        val retry = mutableSetOf<String>()
        /** Notes that just got another phone's words. */
        val merged = mutableMapOf<String, Merged>()
        /** Notes the server will never take as they are, and why. */
        val refused = mutableMapOf<String, Throwable>()
        /** Notes being read by [readAgain]. */
        val reading = mutableSetOf<String>()
    }

    private var held = Held(shelf.load())
    private var retryJob: Job? = null

    val unsent: Map<String, UnsentNote> get() = held.unsent

    /** The waiting notes whose last try can't end well later either ([isFinal]). */
    val refused: Map<String, Throwable> get() = held.refused

    /** How many notes the server took. A read during which this moved may hold the words from before: it is not used. */
    var saves: Int = 0
        private set

    /** The server's note was read ([fresh]), or its copy on this phone was. Words that still wait keep the base they had. */
    fun saw(key: String, note: ServerNote?, fresh: Boolean) {
        if (key in held.unsent) return
        val before = held.seen[key]
        if (!fresh && before != null) return
        val there = note ?: ServerNote("", null)
        held.seen[key] = there
        if (!fresh) return
        held.heardAt[key] = now()
        if (before != null && before.text.trim() != there.text.trim()) {
            held.merged[key] = Merged(before.text, there.text, now() + SEEN_MS)
        }
    }

    /**
     * The server's note now, by [ask]. When a save of it ended while the answer was on its way, that answer may hold the
     * words from before: then it is the saved one.
     */
    suspend fun fresh(key: String, ask: suspend () -> ServerNote?): ServerNote? {
        val mine = held
        val savesBefore = saves
        val seenBefore = mine.seen[key]
        val there = ask()
        if (held !== mine) return there
        if (saves != savesBefore && mine.seen[key] !== seenBefore) return mine.seen[key]
        saw(key, there, fresh = true)
        return there
    }

    /**
     * Reads the notes on screen again, as another phone may have changed them since: one read per note. One that waits
     * here is left out, as [send] looks at the server's note itself. No connection: they stay as they are.
     */
    fun readAgain(keys: Set<String>) {
        val mine = held
        keys.filter { it !in mine.unsent && mine.reading.add(it) }.forEach { key ->
            scope.launch {
                try {
                    val before = mine.seen[key]
                    fresh(key) { read(key) }
                    val there = mine.seen[key]
                    if (held === mine && key !in mine.unsent && there != null && there != before) onRead(key, there)
                } catch (gone: CancellationException) {
                    throw gone
                } catch (_: Exception) {
                    // The next return to the app reads it again.
                } finally {
                    mine.reading -= key
                }
            }
        }
    }

    /**
     * Puts [typed] on this phone at once; nothing when it is what the server already has. An editor may still hand over its
     * text from before another phone's words came into it (the keyboard writes its own copy back): for a moment after
     * that they are put back, or the save would delete them. Returns the text as it is kept.
     */
    fun keep(key: String, typed: String, ticker: String?): String {
        val merged = held.merged[key]?.takeIf { it.until - now() in 0..MERGED_MS }
        val text = if (merged == null) typed else combineNotes(merged.own, typed, merged.text)
        // The editor has the other phone's words now: whoever deletes them from here on means it.
        if (merged != null && text == typed) held.merged -= key
        val before = held.unsent[key]
        val seen = held.seen[key]
        val isServers = seen != null && text.trim() == seen.text.trim()
        when {
            before?.text == text -> return text
            // Typed and taken back before any of it was sent.
            isServers && (before == null || before.sent == null) -> if (before == null) return text else drop(held, key)
            before != null -> put(held, before.copy(text = text, ticker = before.ticker ?: ticker))
            else -> put(held, UnsentNote(key, ticker, text, seen?.updatedAt, baseKnown = seen != null, baseText = seen?.text))
        }
        held.refused -= key
        onChange()
        return text
    }

    /** [keep], then sends it. Null once the server has it, else what went wrong; the text then waits on this phone. */
    suspend fun save(key: String, text: String, ticker: String?): Throwable? {
        keep(key, text, ticker)
        return send(key)
    }

    /** Sends everything that waits: at the start of the app and when a connection comes back. */
    fun sendAll() {
        val mine = held
        // The waits start short again: a connection that just came back often fails its first call.
        retryJob?.cancel()
        retryJob = null
        mine.unsent.keys.toList().forEach { key -> scope.launch { if (held === mine) send(key) } }
    }

    /** Forgets everything, on the phone too: the data was deleted, or the phone moved to another ID. */
    fun clear() {
        held = Held(emptyList())
        retryJob?.cancel()
        retryJob = null
        shelf.clear()
        onChange()
    }

    suspend fun send(key: String): Throwable? {
        val mine = held
        return scope.async {
            mine.locks.getOrPut(key) { Mutex() }.withLock {
                var failure = try {
                    sendNow(mine, key)
                    null
                } catch (gone: CancellationException) {
                    throw gone
                } catch (error: Throwable) {
                    error
                }
                val waiting = mine.unsent[key]
                if (held === mine && waiting != null && waiting.text.isBlank() && isGone(failure)) {
                    // Emptied, and there is nothing left on the server to empty.
                    finish(mine, waiting, ServerNote("", null))
                    failure = null
                }
                if (failure != null && isFinal(failure)) mine.refused[key] = failure else mine.refused -= key
                if (failure != null) mine.heardAt.remove(key)
                if (failure != null && isPassing(failure)) mine.retry += key else mine.retry -= key
                if (held === mine) tryLater(mine)
                failure
            }
        }.await()
    }

    /** Sends [key]'s text until the server has the newest one: the person may type on while an answer is on its way. */
    private suspend fun sendNow(mine: Held, key: String) {
        var refused = 0
        while (held === mine) {
            if (mine.unsent[key] == null) return
            // Not asked for a while, or the last answer was lost: look first. A server that does not know
            // `base_updated_at` would replace the words of another phone without a question.
            if (now() - (mine.heardAt[key] ?: Long.MIN_VALUE / 2) !in 0..HEARD_MS) {
                val there = read(key)
                if (held !== mine) return
                mine.heardAt[key] = now()
                settle(mine, key, there)
                if (mine.unsent[key] == null) return
            }
            val note = mine.unsent[key] ?: return
            val text = note.text.trim()
            if (text.length > OfflineCopy.NOTE_MAX) throw NoteTooLong()
            put(mine, note.copy(sent = text))
            val saved = try {
                write(key, text, note.base)
            } catch (error: ProductApiException) {
                if (error.errorCode != NOTE_CHANGED || ++refused == MAX_REFUSED) throw error
                mine.heardAt.remove(key)
                continue
            }
            if (held !== mine) return
            finish(mine, note, saved)
        }
    }

    /**
     * The server holds [saved] for the text of [sent]. The page learns it first ([onSaved]) and the waiting text goes after
     * that, so the words from before never show in between. What was typed meanwhile goes on waiting, over [saved].
     */
    private suspend fun finish(mine: Held, sent: UnsentNote, saved: ServerNote) {
        val key = sent.key
        saves++
        mine.seen[key] = saved
        mine.heardAt[key] = now()
        onSaved(key, sent.ticker, saved)
        val newest = mine.unsent[key]
        if (held !== mine || newest == null) return
        if (newest.text.trim() == sent.text.trim()) drop(mine, key) else put(mine, newest.copy(base = saved.updatedAt, baseKnown = true, sent = null, baseText = saved.text))
        onChange()
    }

    /** Compares the waiting text with [there], the server's note now, and puts the two together where words would be lost. */
    private suspend fun settle(mine: Held, key: String, there: ServerNote?) {
        val note = mine.unsent[key] ?: return
        val own = note.text.trim()
        val theirs = there?.text.orEmpty().trim()
        val rebased = note.copy(base = there?.updatedAt, baseKnown = true, baseText = there?.text.orEmpty())
        val safe = theirs.isEmpty() || theirs == note.sent || theirs == note.baseText?.trim() ||
            (note.baseKnown && sameTime(note.base, there?.updatedAt))
        when {
            there != null && theirs == own -> finish(mine, note, there)
            safe || (own.isNotEmpty() && theirs in own) -> put(mine, rebased)
            there != null && own in theirs -> {
                mine.merged[key] = Merged(note.text, there.text, now() + MERGED_MS)
                finish(mine, note, there)
                if (held === mine && key !in mine.unsent) onReplaced(key, there.text, false)
            }
            else -> {
                // A try whose answer was lost may be what the other phone wrote on.
                val from = note.sent?.takeIf { it.isNotBlank() && it in theirs } ?: note.baseText
                val both = combineNotes(from, note.text, theirs)
                put(mine, rebased.copy(text = both, sent = null))
                mine.merged[key] = Merged(note.text, both, now() + MERGED_MS)
                onChange()
                onReplaced(key, both, true)
            }
        }
    }

    /** A few more tries by itself while the app stays open; after that the next connection or start sends it. */
    private fun tryLater(mine: Held) {
        if (mine.retry.isEmpty() || retryJob?.isActive == true) return
        retryJob = scope.launch {
            for (wait in RETRY_MS) {
                delay(wait)
                if (held !== mine) return@launch
                mine.retry.toList().forEach { send(it) }
                if (mine.retry.isEmpty()) return@launch
            }
        }
    }

    private fun put(mine: Held, note: UnsentNote) {
        mine.unsent[note.key] = note
        shelf.put(note)
    }

    private fun drop(mine: Held, key: String) {
        mine.unsent.remove(key)
        shelf.remove(key)
    }

    private companion object {
        const val NOTE_CHANGED = "note_changed"
        const val MAX_REFUSED = 3
        const val HEARD_MS = 60_000L
        const val MERGED_MS = 10_000L
        /** A read that brings other words: an editor needs only a moment to show them. */
        const val SEEN_MS = 1_000L
        val RETRY_MS = listOf(5_000L, 15_000L, 60_000L, 300_000L)
    }
}

/** [notes] as the person wrote them: words that still wait on this phone stand in place of the saved text. */
fun withUnsent(notes: List<NoteTrailEntry>, unsent: Collection<UnsentNote>): List<NoteTrailEntry> {
    val waiting = unsent.associateBy { it.key }
    val known = notes.map { it.reportId }.toSet()
    val new = unsent.filter { it.key !in known }.map { NoteTrailEntry(it.key, it.ticker, it.text, null, null, null) }
    return new + notes.map { note -> waiting[note.reportId]?.let { note.copy(text = it.text) } ?: note }
}

/** A failure that ends by itself: no connection, a busy server, a wifi page in between. Asking again later makes sense. */
fun isPassing(error: Throwable): Boolean =
    error is IOException || (error is ProductApiException && (error.code == 408 || error.code == 429 || error.code >= 500 || error.isUnreadable))

/** The note's Deep Dive or company is not there for this ID (any more). */
private fun isGone(error: Throwable?): Boolean = error is ProductApiException && !error.isUnreadable && error.code in listOf(404, 410)

/** The server will never take this text: its Deep Dive is gone, or it is too long. */
fun isFinal(error: Throwable): Boolean =
    error is NoteTooLong || isGone(error) || (error is ProductApiException && !error.isUnreadable && error.code in listOf(413, 422))

private fun sameTime(a: String?, b: String?): Boolean = a == b || (a != null && parseInstantMs(a) != null && parseInstantMs(a) == parseInstantMs(b))
