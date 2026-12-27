package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.copy.OfflineCopy
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the person types is never lost, never looks saved when it is not, and never replaces another phone's words. */
@OptIn(ExperimentalCoroutinesApi::class)
class NoteKeeperTest {
    /** The phone's disk: it outlives the app. */
    private class Shelf : NoteShelf {
        val notes = linkedMapOf<String, String>()
        override fun load() = notes.values.mapNotNull(UnsentNote::fromJson)
        override fun put(note: UnsentNote) { notes[note.key] = note.toJson() }
        override fun remove(key: String) { notes.remove(key) }
        override fun clear() = notes.clear()
    }

    /** The server of today ([knowsBase] false: the last one wins) and the coming one, which answers 409. */
    private class Server(var knowsBase: Boolean) {
        var note: ServerNote? = null
        var online = true
        var loseAnswers = false
        var gate: CompletableDeferred<Unit>? = null
        private var clock = 0
        val writes = mutableListOf<String>()

        fun otherPhone(text: String) { note = ServerNote(text, stamp()) }
        private fun stamp() = "2026-12-27T10:00:%02d.123456Z".format(clock++)

        fun read(): ServerNote? {
            if (!online) throw IOException("offline")
            return note
        }

        suspend fun write(text: String, base: String?): ServerNote {
            if (!online) throw IOException("offline")
            val there = note
            if (knowsBase && there != null && there.text.isNotEmpty() && there.text != text && there.updatedAt != base) {
                throw ProductApiException(409, "This note was changed on another phone.", "note_changed")
            }
            note = ServerNote(text.trim(), stamp())
            writes += text
            if (loseAnswers) throw IOException("the answer was lost")
            val answer = note!!
            gate?.await()
            return answer
        }
    }

    private val shelf = Shelf()
    private val replaced = mutableListOf<String>()
    private val saved = mutableListOf<String>()

    private fun TestScope.open(server: Server) = NoteKeeper(
        scope = backgroundScope,
        shelf = shelf,
        read = { server.read() },
        write = { _, text, base -> server.write(text, base) },
        onChange = {},
        onSaved = { _, _, note -> saved += note.text },
        onReplaced = { _, text, _ -> replaced += text },
        now = { testScheduler.currentTime },
    )

    private fun both(test: suspend TestScope.(Server) -> Unit) = listOf(true, false).forEach { knows ->
        shelf.clear(); replaced.clear(); saved.clear()
        runTest { test(Server(knows)) }
    }

    @Test
    fun `a note is on the phone before the server hears of it, and off it once saved`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        keeper.keep(KEY, "Services grow", "AAPL")
        assertEquals("Services grow", shelf.load().single().text)
        assertNull(keeper.save(KEY, "Services grow", "AAPL"))
        assertEquals("Services grow", server.note?.text)
        assertTrue(shelf.notes.isEmpty())
    }

    @Test
    fun `a note written without a connection survives a closed app and is sent at the next start`() = both { server ->
        server.otherPhone("Old words")
        val before = open(server)
        before.saw(KEY, server.note, fresh = true)
        server.online = false
        assertTrue(before.save(KEY, "Old words, and new ones", "AAPL") is IOException)

        val after = open(server)
        assertEquals(setOf(KEY), after.unsent.keys)
        server.online = true
        after.sendAll()
        advanceTimeBy(1)
        assertEquals("Old words, and new ones", server.note?.text)
        assertTrue(after.unsent.isEmpty())
        assertTrue("nobody else changed it", replaced.isEmpty())
    }

    @Test
    fun `it is tried again by itself while the app stays open`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        server.online = false
        assertNotNull(keeper.save(KEY, "Why", "AAPL"))
        server.online = true
        advanceTimeBy(16_000)
        assertEquals("Why", server.note?.text)
        assertTrue(keeper.unsent.isEmpty())
    }

    @Test
    fun `a connection that comes back and fails its first call sends the note soon after`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        server.online = false
        assertNotNull(keeper.save(KEY, "Why", "AAPL"))
        advanceTimeBy(100_000) // The next try by itself is minutes away.
        keeper.sendAll()
        advanceTimeBy(1)
        server.online = true
        advanceTimeBy(6_000)
        assertEquals("Why", server.note?.text)
    }

    @Test
    fun `words typed while the answer is on its way are sent after it`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        val gate = CompletableDeferred<Unit>().also { server.gate = it }
        val first = async { keeper.save(KEY, "Services grow", "AAPL") }
        runCurrent()
        keeper.keep(KEY, "Services grow faster than phones", "AAPL")
        server.gate = null
        gate.complete(Unit)
        assertNull(first.await())
        assertEquals("Services grow faster than phones", server.note?.text)
        assertEquals(listOf("Services grow", "Services grow faster than phones"), server.writes)
        assertTrue(keeper.unsent.isEmpty())
        assertTrue(replaced.isEmpty())
    }

    @Test
    fun `the page that asked for a save may close without cutting it off`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        val gate = CompletableDeferred<Unit>().also { server.gate = it }
        val page = launch { keeper.save(KEY, "Why", "AAPL") }
        runCurrent()
        page.cancel()
        gate.complete(Unit)
        runCurrent()
        assertTrue(keeper.unsent.isEmpty())
        assertEquals(listOf("Why"), saved)
    }

    @Test
    fun `a newer note of another phone is kept with the own one below it`() = both { server ->
        server.otherPhone("Old")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        server.online = false
        assertNotNull(keeper.save(KEY, "Written on the train", "AAPL"))
        server.online = true
        server.otherPhone("Written on the tablet")
        assertNull(keeper.send(KEY))
        val text = server.note!!.text
        assertTrue(text, text.startsWith("Written on the train") && text.endsWith("Written on the tablet"))
        assertEquals(listOf(text), replaced)
        assertTrue(keeper.unsent.isEmpty())
    }

    @Test
    fun `the new server refuses a note that is older than another phone's, and both stay`() = runTest {
        val server = Server(knowsBase = true)
        server.otherPhone("Old")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        server.otherPhone("Written on the tablet a second ago")
        assertNull(keeper.save(KEY, "Written here", "AAPL"))
        assertEquals(joinNotes("Written here", "Written on the tablet a second ago"), server.note?.text)
    }

    @Test
    fun `an editor that still holds the text from before the join does not delete the other phone's words`() = both { server ->
        server.otherPhone("Old")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        server.online = false
        assertNotNull(keeper.save(KEY, "Written slowl", "AAPL"))
        server.online = true
        server.otherPhone("From the tablet")
        assertNull(keeper.send(KEY))
        assertNull(keeper.save(KEY, "Written slowly", "AAPL"))
        assertEquals(joinNotes("Written slowly", "From the tablet"), server.note?.text)
        // Seen by now: taking them out is the person's own choice.
        advanceTimeBy(11_000)
        assertNull(keeper.save(KEY, "Written slowly", "AAPL"))
        assertEquals("Written slowly", server.note?.text)
    }

    @Test
    fun `a note over one that could not be read is added to it`() = both { server ->
        server.otherPhone("A long note from before")
        val keeper = open(server)
        assertNull(keeper.save(KEY, "First words", "AAPL"))
        assertEquals(joinNotes("First words", "A long note from before"), server.note?.text)
    }

    @Test
    fun `a lost answer is not taken for another phone`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        server.loseAnswers = true
        assertNotNull(keeper.save(KEY, "Services", "AAPL"))
        server.loseAnswers = false
        assertNull(keeper.save(KEY, "Services grow", "AAPL"))
        assertEquals("Services grow", server.note?.text)
        assertTrue(replaced.isEmpty())
    }

    @Test
    fun `a cleared note never deletes what another phone wrote`() = both { server ->
        server.otherPhone("Old")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        server.online = false
        assertNotNull(keeper.save(KEY, "", "AAPL"))
        server.online = true
        server.otherPhone("New words")
        assertNull(keeper.send(KEY))
        assertEquals("New words", server.note?.text)
        assertEquals(listOf("New words"), replaced)
    }

    @Test
    fun `typed and taken back leaves nothing waiting, and a space is no change`() = both { server ->
        server.otherPhone("Services")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        keeper.keep(KEY, "Services g", "AAPL")
        keeper.keep(KEY, "Services ", "AAPL")
        assertTrue(keeper.unsent.isEmpty())
        assertTrue(shelf.notes.isEmpty())
    }

    @Test
    fun `going back to the old words after a failed save is saved too`() = both { server ->
        server.otherPhone("Old")
        val keeper = open(server)
        keeper.saw(KEY, server.note, fresh = true)
        server.loseAnswers = true
        assertNotNull(keeper.save(KEY, "New", "AAPL"))
        server.loseAnswers = false
        assertNull(keeper.save(KEY, "Old", "AAPL"))
        assertEquals("Old", server.note?.text)
    }

    @Test
    fun `a note over the limit stays on the phone and is not sent`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        assertTrue(keeper.save(KEY, "x".repeat(OfflineCopy.NOTE_MAX + 1), "AAPL") is NoteTooLong)
        assertNull(server.note)
        assertEquals(1, shelf.notes.size)
        assertNull(keeper.save(KEY, "x".repeat(OfflineCopy.NOTE_MAX), "AAPL"))
        assertTrue(shelf.notes.isEmpty())
    }

    @Test
    fun `deleting the data removes what waits, also when an answer comes later`() = both { server ->
        val keeper = open(server)
        keeper.saw(KEY, null, fresh = true)
        val gate = CompletableDeferred<Unit>().also { server.gate = it }
        val save = async { keeper.save(KEY, "Why", "AAPL") }
        runCurrent()
        keeper.clear()
        assertTrue(shelf.notes.isEmpty())
        gate.complete(Unit)
        save.await()
        advanceUntilIdle()
        assertTrue(shelf.notes.isEmpty())
        assertTrue(saved.isEmpty())
    }

    @Test
    fun `an editor takes over the words of another phone without losing what is being typed`() {
        assertEquals("New", noteDraftAfter("Old", "Old", "New"))
        assertNull("the space just typed stays", noteDraftAfter("Services ", "Services ", "Services"))
        assertEquals("New", noteDraftAfter("Services ", "Services", "New"))
        assertEquals("words of another phone are added", joinNotes("My words", "New"), noteDraftAfter("My words", "Old", "New"))
        assertNull("an own text that comes back is no news", noteDraftAfter("Mine and more", "Old", "Mine", listOf("Mine")))
        assertNull("nor is an emptied note", noteDraftAfter("My words", "Old", ""))
        assertEquals(
            "joined before the editor saw its own text again",
            joinNotes("Mine and more", "Theirs"),
            noteDraftAfter("Mine and more", "Old", joinNotes("Mine", "Theirs"), listOf("Mine"))
        )
        assertEquals(joinNotes("Mine and more", "Theirs"), noteDraftAfter("Mine and more", "Mine", joinNotes("Mine", "Theirs")))
    }

    @Test
    fun `lists show what waits in place of the saved words`() {
        fun note(key: String, text: String) = NoteTrailEntry(key, "AAPL", text, "2026-12-01T00:00:00Z", "2025", null)
        val waiting = listOf(UnsentNote("r1", "AAPL", "new", null, true), UnsentNote("r3", "AAPL", "first", null, true))
        assertEquals(listOf("first", "new", "other"), withUnsent(listOf(note("r1", "old"), note("r2", "other")), waiting).map { it.text })
    }

    @Test
    fun `only failures that end by themselves are tried again`() {
        assertTrue(isPassing(IOException()))
        assertTrue(isPassing(ProductApiException(503, "Busy")))
        assertTrue(isPassing(ProductApiException(429, "Wait")))
        assertFalse(isPassing(ProductApiException(422, "Too long")))
        assertFalse(isPassing(ProductApiException(401, "No")))
    }

    private companion object {
        const val KEY = "report-1"
    }
}
