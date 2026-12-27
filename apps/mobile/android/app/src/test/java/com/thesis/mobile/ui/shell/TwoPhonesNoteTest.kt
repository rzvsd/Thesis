package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.screens.openNoteKeys
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Two phones on one note, and notes the server never takes (review of 27 December 2026: R-1, R-2, R-5). */
@OptIn(ExperimentalCoroutinesApi::class)
class TwoPhonesNoteTest {
    private class Shelf : NoteShelf {
        val notes = linkedMapOf<String, String>()
        override fun load() = notes.values.mapNotNull(UnsentNote::fromJson)
        override fun put(note: UnsentNote) { notes[note.key] = note.toJson() }
        override fun remove(key: String) { notes.remove(key) }
        override fun clear() = notes.clear()
    }

    private class Server(text: String) {
        private var clock = 0
        var note = ServerNote(text, stamp())
        var failure: Exception? = null
        var reads = 0
        var readGate: CompletableDeferred<Unit>? = null
        private fun stamp() = "2026-12-27T10:%02d:%02d.123456Z".format(clock / 60, clock++ % 60)

        suspend fun read(): ServerNote {
            reads++
            failure?.let { throw it }
            val answer = note
            readGate?.await()
            return answer
        }

        fun write(text: String, base: String?): ServerNote {
            failure?.let { throw it }
            if (note.text.isNotEmpty() && note.text != text && note.updatedAt != base) {
                throw ProductApiException(409, "This note was changed on another phone.", "note_changed")
            }
            return ServerNote(text.trim(), stamp()).also { note = it }
        }
    }

    /** A phone with the note's page open: the editor follows its note as `rememberNoteDraft` does. */
    private inner class Phone(private val test: TestScope, private val server: Server) {
        val shelf = Shelf()
        var draft = server.note.text
        private var stored = draft
        private val sent = mutableListOf<String>()
        val keeper = NoteKeeper(
            scope = test.backgroundScope, shelf = shelf,
            read = { server.read() }, write = { _, text, base -> server.write(text, base) },
            onChange = {}, onSaved = { _, _, _ -> }, onReplaced = { _, text, _ -> show(text) },
            now = { test.testScheduler.currentTime }, onRead = { _, note -> show(note.text) },
        ).also { it.saw(KEY, server.note, fresh = true) }

        fun show(text: String) {
            if (text == stored) return
            noteDraftAfter(draft, stored, text, sent)?.let { draft = it }
            stored = text
        }

        suspend fun type(words: String) {
            draft += words
            sent += draft
            assertNull(keeper.save(KEY, draft, "AAPL"))
            show(server.note.text)
        }

        fun comeBack() {
            keeper.sendAll()
            keeper.readAgain(setOf(KEY))
            test.runCurrent()
        }
    }

    private fun switches(start: String, readsAgain: Boolean) = runTest {
        val server = Server(start)
        val phones = listOf(Phone(this, server), Phone(this, server))
        val typed = StringBuilder()
        repeat(10) { round ->
            advanceTimeBy(300_000)
            val phone = phones[round % 2]
            if (readsAgain) phone.comeBack()
            val words = " Word$round."
            phone.type(words)
            typed.append(words)
        }
        val text = server.note.text
        assertEquals(text, start.length + typed.length, text.length)
        repeat(10) { assertEquals(text, 2, text.split("Word$it.").size) }
        assertFalse(text, OfflineCopy.NOTE_FROM_OTHER_PHONE in text)
        assertTrue(phones.all { it.keeper.unsent.isEmpty() })
    }

    @Test
    fun `ten switches between two phones add only the new words`() {
        switches("Good company. " + "Services grow every year. ".repeat(9).trim(), readsAgain = true)
        switches("What I believe\n\nServices grow", readsAgain = true)
    }

    @Test
    fun `also when the open page was not read again`() {
        switches("Good company.", readsAgain = false)
        switches("What I believe\n\nServices grow", readsAgain = false)
    }

    @Test
    fun `an offline phone and another one add to the same note`() = runTest {
        val server = Server("Good company.")
        val phone = Phone(this, server)
        server.failure = IOException("offline")
        phone.keeper.save(KEY, "Good company. Safe.", "AAPL")
        server.failure = null
        server.write("Good company. Cheap.", server.note.updatedAt)
        // The app was closed: the text it was written over comes back from the phone.
        val after = NoteKeeper(
            backgroundScope, phone.shelf, { server.read() }, { _, text, base -> server.write(text, base) }, {}, { _, _, _ -> }, { _, _, _ -> },
            now = { testScheduler.currentTime },
        )
        assertNull(after.send(KEY))
        assertEquals("Good company. Safe. Cheap.", server.note.text)
    }

    @Test
    fun `a note kept by an older version still loads, and is joined as before`() = runTest {
        val old = """{"key":"$KEY","text":"Good. Safe.","base_known":true,"ticker":"AAPL","base":"2026-12-01T00:00:00Z"}"""
        assertEquals(UnsentNote(KEY, "AAPL", "Good. Safe.", "2026-12-01T00:00:00Z", true), UnsentNote.fromJson(old))
        val note = UnsentNote(KEY, "AAPL", "new", "b", true, sent = "s", baseText = "old")
        assertEquals(note, UnsentNote.fromJson(note.toJson()))
        assertEquals(joinNotes("Good. Safe.", "Good. Cheap."), combineNotes(null, "Good. Safe.", "Good. Cheap."))
    }

    @Test
    fun `two changes come together without the common part, or both stay whole`() {
        fun both(base: String, own: String, theirs: String) = combineNotes(base, own, theirs)
        assertEquals("Now: Good company. Cheap.", both("Good company.", "Now: Good company.", "Good company. Cheap."))
        assertEquals("a changed\nb\nc too", both("a\nb\nc", "a changed\nb\nc", "a\nb\nc too"))
        assertEquals("a\nmine\nb\ntheirs\nc", both("a\nb\nc", "a\nmine\nb\nc", "a\nb\ntheirs\nc"))
        assertEquals("one line went, one came", "a\nc\nd", both("a\nb\nc", "a\nc", "a\nb\nc\nd"))
        assertEquals("Good computer, cheap", both("Good comp", "Good comp, cheap", "Good computer"))
        // The same words changed twice, or a word that went on in two ways: in doubt, so nothing is guessed.
        assertEquals(joinNotes("Not cheap", "Very cheap now"), both("It is cheap", "Not cheap", "Very cheap now"))
        assertEquals(joinNotes("Good company", "Good computer"), both("Good comp", "Good company", "Good computer"))
        assertEquals("a word that also stands elsewhere is not taken for there", "Good. Buy. Good.", both("Good.", "Good. Buy.", "Good. Good."))
    }

    /** Every pair of changes to a small note: a word that one side wrote is never missing. */
    @Test
    fun `no word that was written is ever lost`() {
        val base = "alpha beta\ngamma\n\ndelta"
        val changes = listOf<(String, String) -> String>(
            { t, w -> "$t $w" }, { t, w -> "$t\n$w" }, { t, w -> "$w $t" }, { t, w -> "$w\n$t" }, { t, w -> t.replace("gamma", w) },
            { t, w -> t.replace("beta", "$w beta") }, { t, w -> t.replace("gamma\n", "$w\n") }, { _, w -> w }, { t, w -> t.replace("\ndelta", w) },
            { t, w -> t + w }, { t, w -> w + t }, { t, w -> t.replace("alpha beta\n", "") + "\n$w" },
        )
        for (a in changes) for (b in changes) for (c in changes) {
            val own = c(a(base, "own1"), "own2")
            val theirs = b(base, "theirs1")
            val text = combineNotes(base, own, theirs)
            val written = own.words() + theirs.words() - base.words()
            assertTrue("$own\n+\n$theirs\n=\n$text", written.all { it in text })
            assertEquals("asked again, nothing is added", text, combineNotes(own, text, text))
        }
    }

    private fun String.words() = split(Regex("\\s+")).filter { it.isNotEmpty() }.toSet()

    @Test
    fun `the open editor takes the merged text without doubling`() {
        assertEquals("Good. Safe. More. Cheap.", noteDraftAfter("Good. Safe. More.", "Good.", "Good. Safe. Cheap.", listOf("Good. Safe.")))
        assertEquals("Good. Safer Cheap.", noteDraftAfter("Good. Safer", "Good. Safe", "Good. Safe Cheap."))
        assertNull("it has them", noteDraftAfter("Good. Safe. Cheap. More.", "Good. Safe.", "Good. Safe. Cheap."))
    }

    @Test
    fun `words typed in the moment after a read do not delete what it brought`() = runTest {
        val server = Server("Good.")
        val phone = Phone(this, server)
        server.write("Good. Cheap.", server.note.updatedAt)
        phone.keeper.readAgain(setOf(KEY))
        runCurrent()
        assertEquals("Good. Safe. Cheap.", phone.keeper.keep(KEY, "Good. Safe.", "AAPL"))
    }

    @Test
    fun `a return to the app reads each open note once, and none that is being written`() = runTest {
        val server = Server("Good.")
        val phone = Phone(this, server)
        server.readGate = CompletableDeferred()
        phone.keeper.readAgain(setOf(KEY, "company:AAPL"))
        phone.keeper.readAgain(setOf(KEY)) // A turn of the phone, while the answer is on its way.
        runCurrent()
        assertEquals(2, server.reads)
        // Typed while the answer is on its way: it is left alone.
        phone.keeper.keep(KEY, "Good. Typing", "AAPL")
        phone.draft = "Good. Typing"
        server.readGate!!.complete(Unit)
        server.readGate = null
        runCurrent()
        assertEquals("Good. Typing", phone.draft)
        phone.keeper.readAgain(setOf(KEY))
        runCurrent()
        assertEquals("it waits here: sending it looks itself", 2, server.reads)
    }

    @Test
    fun `the company page and the open Deep Dive name their notes once`() {
        val detail = NameDetailView(
            ticker = "AAPL", snapshot = null, delta = null, summary = null, alerts = emptyList(), reports = emptyList(),
            notesTrail = listOf(NoteTrailEntry("r1", "AAPL", "Why", "2026-12-01T00:00:00Z", "2025", null)),
        )
        assertEquals(setOf(companyNoteKey("AAPL"), "r1"), openNoteKeys(detail, "r1"))
        assertEquals(setOf("r2"), openNoteKeys(null, "r2"))
        assertTrue(openNoteKeys(null, null).isEmpty())
    }

    /** R-5: the read left before the save, and its answer came after it. */
    @Test
    fun `a Deep Dive opened while its note is sent shows the new words`() = runTest {
        val server = Server("Old words")
        val phone = Phone(this, server)
        val gate = CompletableDeferred<Unit>().also { server.readGate = it }
        val opened = async { phone.keeper.fresh(KEY) { server.read() } }
        runCurrent()
        assertNull(phone.keeper.save(KEY, "Old words and new ones", "AAPL"))
        gate.complete(Unit)
        assertEquals("Old words and new ones", opened.await()?.text)
        assertTrue(phone.keeper.unsent.isEmpty())
        // What is typed next is over the saved note, so nothing has to be put together.
        assertNull(phone.keeper.save(KEY, "Old words and new ones, too", "AAPL"))
        assertEquals("Old words and new ones, too", server.note.text)
    }

    // ---- Second review: N-1, N-2

    @Test
    fun `the cursor moves with the words around it`() {
        fun moved(old: String, new: String): String {
            val at = old.indexOf('|')
            val text = new.replace("|", "")
            val now = cursorAfter(old.replace("|", ""), text, at)
            return text.substring(0, now) + "|" + text.substring(now)
        }
        for ((old, new) in listOf(
            "Good company.|" to "First. Good company.|",
            "Good company.|" to "Good company.| Cheap.",
            "Good| company." to "First. Good| company.",
            "Good| company." to "First. Good| company. Cheap.",
            "Buy at ten.| Sell later." to "Top. Buy at ten.| Sell never.",
            "Old words|" to "Something else|",
            "|Good" to "|First. Good",
            "Good|" to "|",
        )) assertEquals(new, moved(old, new))
    }

    /** Put back once for a keyboard that writes its old copy; deleted by the person, they stay away. */
    @Test
    fun `another phone's words can be deleted right after they came`() = runTest {
        val server = Server("Good company.")
        val phone = Phone(this, server)
        server.write("Good company. Cheap.", server.note.updatedAt)
        phone.keeper.saw(KEY, server.note, fresh = true)
        val shown = phone.keeper.keep(KEY, "Good company. Mine.", "AAPL")
        assertTrue(shown, "Cheap." in shown && "Mine." in shown)
        assertEquals(shown + "!", phone.keeper.keep(KEY, "$shown!", "AAPL"))
        for (text in listOf("Good company. Chea", "Good company. Ch", "Good company.x")) {
            assertEquals(text, phone.keeper.keep(KEY, text, "AAPL"))
        }
    }

    // ---- R-2

    @Test
    fun `a note refused for good lets the person go on once they saw it`() = runTest {
        val server = Server("Old")
        val phone = Phone(this, server)
        val keeper = phone.keeper
        fun stop(shown: List<RefusedNote> = emptyList()) = codeStop(keeper.unsent.values, keeper.refused, shown)
        assertNull(stop())

        server.failure = IOException("offline")
        keeper.save(KEY, "Written on the train", "MSFT")
        assertEquals(OfflineCopy.codeNotesWaiting("MSFT"), stop()?.message)
        assertEquals("nothing to leave behind", emptyList<RefusedNote>(), stop()?.notes)

        for (error in listOf(ProductApiException(404, "Gone", "report_not_found"), ProductApiException(422, "No"))) {
            server.failure = error
            keeper.send(KEY)
            val stopped = stop()!!
            assertEquals(listOf(RefusedNote(KEY, "MSFT", "Written on the train", tooLong = false)), stopped.notes)
            assertNull(stop(shown = stopped.notes))
        }
        // Another text than the one that was shown is shown first.
        val shown = stop()!!.notes
        keeper.save(KEY, "Written on the train, and more", "MSFT")
        assertEquals("Written on the train, and more", stop(shown)!!.notes.single().text)

        server.failure = null
        keeper.save(KEY, "x".repeat(OfflineCopy.NOTE_MAX + 1), "MSFT")
        assertTrue(stop()!!.notes.single().tooLong)
        // A second note that only waits for a connection still stops it.
        server.failure = ProductApiException(503, "Busy")
        keeper.save("r2", "Why", "AAPL")
        assertEquals(OfflineCopy.codeNotesWaiting("AAPL"), stop(stop()!!.notes)?.message)
    }

    @Test
    fun `a wifi page in between is no refusal`() {
        assertFalse(isFinal(ProductApiException(404, "Unexpected", com.thesis.mobile.network.ApiAnswer.UNREADABLE)))
        assertFalse(isFinal(ProductApiException(401, "No")))
        assertTrue(isFinal(NoteTooLong()))
    }

    @Test
    fun `an emptied note whose Deep Dive is gone leaves the phone`() = runTest {
        val server = Server("Old")
        val phone = Phone(this, server)
        server.failure = ProductApiException(404, "Gone", "report_not_found")
        assertTrue(phone.keeper.save(KEY, "Old and new", "MSFT") is ProductApiException)
        assertNull(phone.keeper.save(KEY, "", "MSFT"))
        assertTrue(phone.keeper.unsent.isEmpty() && phone.shelf.notes.isEmpty())
    }

    private companion object {
        const val KEY = "report-1"
    }
}
