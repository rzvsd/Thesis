@file:OptIn(androidx.compose.ui.test.ExperimentalTestApi::class)

package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.runtime.saveable.SaveableStateRegistry
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.thesis.mobile.ui.components.LocalUnsentNotes
import com.thesis.mobile.ui.components.NOTE_AUTOSAVE_MS
import com.thesis.mobile.ui.components.NoteBlock
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.screens.NameNote
import com.thesis.mobile.ui.screens.WhyThisCompany
import com.thesis.mobile.ui.shell.NoteKeeper
import com.thesis.mobile.ui.shell.NoteShelf
import com.thesis.mobile.ui.shell.ServerNote
import com.thesis.mobile.ui.shell.UnsentNote
import com.thesis.mobile.ui.shell.joinNotes
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** The note editor on the real [NoteKeeper]: nothing typed is lost, and nothing looks saved when it is not. */
class NoteKeepingTest {

    @get:Rule
    val rule = createComposeRule()

    private val disk = linkedMapOf<String, String>()
    private val shelf = object : NoteShelf {
        override fun load() = disk.values.mapNotNull(UnsentNote::fromJson)
        override fun put(note: UnsentNote) { disk[note.key] = note.toJson() }
        override fun remove(key: String) { disk.remove(key) }
        override fun clear() = disk.clear()
    }
    private var server: ServerNote? = null
    private var online = true
    private var gate: CompletableDeferred<Unit>? = null
    private var stamps = 0

    /** What the running app holds; a closed app loses it. */
    private inner class App {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        var stored by mutableStateOf(server?.text.orEmpty())
        var unsent by mutableStateOf(emptyMap<String, String>())
        val keeper: NoteKeeper = NoteKeeper(
            scope, shelf,
            read = { if (online) server else throw IOException("offline") },
            write = { _, text, _ ->
                if (!online) throw IOException("offline")
                val answer = ServerNote(text.trim(), "2026-12-27T10:00:%02dZ".format(stamps++))
                server = answer
                gate?.await()
                answer
            },
            onChange = { show() },
            onSaved = { _, _, note -> stored = note.text },
            onReplaced = { _, _, _ -> },
        )

        fun show() {
            keeper.unsent[KEY]?.let { stored = it.text }
            unsent = keeper.unsent.values.associate { it.key to it.text }
        }
    }

    private var app by mutableStateOf<App?>(null)
    private var registry = SaveableStateRegistry(null) { true }

    private fun start(saved: Map<String, List<Any?>>? = null) {
        registry = SaveableStateRegistry(saved) { true }
        app = App().also { it.show(); it.keeper.sendAll() }
    }

    private fun show() = rule.setContent {
        app?.let { app ->
            CompositionLocalProvider(LocalSaveableStateRegistry provides registry, LocalUnsentNotes provides app.unsent) {
                ThesisTheme(mode = ThemeMode.Light) {
                    Column {
                        WhyThisCompany(
                            "AAPL", NameNote(KEY, null, null, app.stored, null), loading = false, unread = false, focus = true, onRetry = {},
                            onSaveNote = { key, text -> app.keeper.save(key, text, "AAPL") == null },
                            onLeaveNote = { key, text -> app.scope.launch { app.keeper.save(key, text, "AAPL") } },
                            onShareNote = null,
                        )
                    }
                }
            }
        }
    }

    private fun type(text: String) = rule.onNode(hasSetTextAction()).performTextInput(text)
    private fun pass(ms: Long) {
        rule.mainClock.advanceTimeBy(ms)
        rule.waitForIdle()
    }
    private fun box(text: String) = rule.onNode(hasSetTextAction() and hasText(text)).assertExists()
    private fun failed() = rule.onAllNodesWithText(OfflineCopy.NOTE_NOT_SAVED).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun aNoteTypedOfflineSurvivesTheEndOfTheAppAndIsSentLater() {
        online = false
        start()
        show()
        type("I buy because of services")
        pass(3_000)
        assertTrue(failed())
        val saved = registry.performSave()
        app = null // Stopped by the phone.
        rule.waitForIdle()
        start(saved)
        rule.waitForIdle()
        box("I buy because of services")
        assertTrue("still marked", failed())
        app = null // Force stop: not even the saved state is left.
        rule.waitForIdle()
        online = true
        start()
        pass(3_000)
        box("I buy because of services")
        assertEquals("I buy because of services", server?.text)
        assertEquals(false, failed())
        assertTrue(disk.isEmpty())
    }

    @Test
    fun aPauseAfterASpaceKeepsTheSpace() {
        start()
        show()
        type("Services ")
        pass(NOTE_AUTOSAVE_MS + 500)
        assertEquals("Services", server?.text)
        type("grow")
        pass(3_000)
        assertEquals("Services grow", server?.text)
        box("Services grow")
    }

    @Test
    fun anAnswerNeverTakesBackWhatWasTypedMeanwhile() {
        start()
        show()
        gate = CompletableDeferred()
        type("Services grow")
        pass(NOTE_AUTOSAVE_MS + 200)
        type(" faster")
        rule.waitForIdle()
        gate!!.complete(Unit)
        gate = null
        pass(100)
        box("Services grow faster")
        pass(3_000)
        box("Services grow faster")
        assertEquals("Services grow faster", server?.text)
    }

    /** The other phone's words come back in the same frame as the own ones were kept, while the person types on. */
    @Test
    fun anotherPhonesWordsAreNotTypedAway() {
        start()
        show()
        type("Mine")
        pass(3_000)
        server = ServerNote("Theirs", "2026-12-27T11:00:00Z")
        online = false
        type(" and more")
        pass(3_000)
        online = true
        rule.mainClock.autoAdvance = false
        type(" words")
        rule.runOnUiThread { app!!.keeper.sendAll() }
        rule.mainClock.autoAdvance = true
        pass(5_000)
        assertEquals(joinNotes("Mine and more words", "Theirs"), server?.text)
        box(joinNotes("Mine and more words", "Theirs"))
    }

    @Test
    fun aNoteThatWasReadAgainWhileTypingIsAddedToo() {
        start()
        show()
        rule.mainClock.autoAdvance = false // Within the wait of the autosave.
        type("Mine")
        rule.mainClock.advanceTimeByFrame()
        rule.runOnUiThread { app!!.stored = "Theirs" }
        rule.mainClock.advanceTimeBy(100)
        rule.mainClock.autoAdvance = true
        type("!") // Also starts the cursor again: one that began on a stopped clock never lets the test go idle.
        pass(3_000)
        val text = server!!.text
        assertTrue(text, "Mine" in text && "Theirs" in text)
    }

    @Test
    fun aFailedNoteTurnsSavedWhenThePhoneSendsItByItself() {
        online = false
        start()
        show()
        type("Why")
        pass(3_000)
        assertTrue(failed())
        online = true
        rule.runOnIdle { app!!.keeper.sendAll() }
        pass(1_000)
        assertEquals(false, failed())
        rule.onNodeWithText("Saved").assertExists()
    }

    /** Another phone wrote on the note while this one lay in a pocket: the editor takes over the new words only (R-1). */
    @Test
    fun aNoteReadAgainWhileTypingGetsOnlyTheNewWords() {
        start()
        show()
        type("Good company. Safe.")
        pass(3_000)
        rule.mainClock.autoAdvance = false // Within the wait of the autosave.
        type(" Mine.")
        rule.mainClock.advanceTimeByFrame()
        server = ServerNote("Good company. Safe. Cheap.", "2026-12-27T11:00:00Z")
        rule.runOnUiThread {
            app!!.keeper.saw(KEY, server, fresh = true)
            app!!.stored = server!!.text
        }
        rule.mainClock.advanceTimeBy(100)
        rule.mainClock.autoAdvance = true
        type("!")
        pass(3_000)
        val text = server!!.text
        assertTrue(text, listOf("Good company.", "Safe.", "Mine.", "Cheap.").all { text.split(it).size == 2 })
        box(text)
    }

    /** The other phone wrote in front of the cursor: the next letters still follow the own words (N-1). */
    @Test
    fun theCursorStaysBehindItsWords() {
        start()
        show()
        type("Good company.")
        pass(3_000)
        fun fromOtherPhone(text: String) {
            server = ServerNote(text, "2026-12-27T11:00:%02dZ".format(stamps++))
            rule.runOnIdle {
                app!!.keeper.saw(KEY, server, fresh = true)
                app!!.stored = text
            }
            rule.waitForIdle()
        }
        fromOtherPhone("First. Good company.")
        type(" Solid.")
        pass(3_000)
        assertEquals("First. Good company. Solid.", server?.text)
        // Taking them away again is a change like any other, also when the note then reads as it once did here (N-3).
        pass(3_000)
        fromOtherPhone("First. Good company.")
        box("First. Good company.")
        type(" Cheap.")
        pass(3_000)
        assertEquals("First. Good company. Cheap.", server?.text)
    }

    /** The empty note of one company waits; the empty box of another one has nothing to save (R-4). */
    @Test
    fun anEmptyNoteOfAnotherCompanyIsNotUnsaved() {
        fun page(company: String) = rule.runOnIdle { ticker = company }
        rule.setContent {
            CompositionLocalProvider(LocalUnsentNotes provides mapOf("company:NVDA" to "")) {
                ThesisTheme(mode = ThemeMode.Light) {
                    key(ticker) {
                        WhyThisCompany(
                            ticker, NameNote("company:$ticker", null, null, "", null), loading = false, unread = false, focus = true,
                            onRetry = {}, onSaveNote = { _, _ -> true }, onLeaveNote = { _, _ -> }, onShareNote = null,
                        )
                    }
                }
            }
        }
        assertTrue(failed())
        page("AAPL")
        rule.waitForIdle()
        assertEquals(false, failed())
    }

    private var ticker by mutableStateOf("NVDA")

    @Test
    fun tryAgainSendsIt() {
        online = false
        start()
        show()
        type("Why")
        pass(3_000)
        online = true
        rule.onNodeWithText(OfflineCopy.NOTE_TRY_AGAIN).performClick()
        pass(2_000)
        assertEquals("Why", server?.text)
        assertEquals(false, failed())
    }

    @Test
    fun wordsOverTheLimitAreRefusedAndSaidSo() {
        var text by mutableStateOf("x".repeat(OfflineCopy.NOTE_MAX - 1))
        rule.setContent { ThesisTheme(mode = ThemeMode.Light) { NoteBlock(text, { text = it }) } }
        type("ab")
        rule.runOnIdle { assertEquals(OfflineCopy.NOTE_MAX - 1, text.length) }
        rule.onNodeWithText(OfflineCopy.NOTE_NO_ROOM).assertExists()
        type("a")
        rule.runOnIdle { assertEquals(OfflineCopy.NOTE_MAX, text.length) }
        rule.onNodeWithText(OfflineCopy.noteCount(OfflineCopy.NOTE_MAX)).assertExists()
        rule.onAllNodesWithText(OfflineCopy.NOTE_NO_ROOM).fetchSemanticsNodes().let { assertTrue(it.isEmpty()) }
    }

    private companion object {
        const val KEY = "company:AAPL"
    }
}
