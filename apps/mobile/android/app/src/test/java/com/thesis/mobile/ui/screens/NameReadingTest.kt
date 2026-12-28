package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.SnapshotDelta
import com.thesis.mobile.model.SnapshotPoint
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which stored thesis readings count, their reasons in plain words, and where your notes on a company show. */
class NameReadingTest {

    private val now = Instant.parse("2026-11-25T15:00:00Z")
    private val fmt = Fmt(Clock.fixed(now, ZoneOffset.UTC), ZoneOffset.UTC, is24h = true)

    /** What `evaluators/monitor.ts` stores for a followed company without a Deep Dive. */
    private val placeholder = ThesisMonitorSnapshotView("JPM", "unresolved", "No Deep Dive yet for this name.", 0.0, updatedAt = "2026-11-25T14:00:00Z")
    private val real = placeholder.copy(state = "intact", reason = "New evidence still fits the thesis.", score = 0.7, reportId = "r1")

    @Test
    fun `a company without a Deep Dive never reads as a score of 0`() {
        val row = buildBoardRows(BoardInputs(listOf("JPM"), listOf(placeholder)), fmt, now).single()
        assertEquals(NamesCopy.NO_REPORT, row.line2)
        assertNull(row.figure)
        val detail = NameDetailView("JPM", placeholder, null, null, emptyList(), emptyList(), emptyList())
        assertTrue(monitorTiles(detail, 0L, now, fmt, ZoneOffset.UTC).isEmpty())
    }

    @Test
    fun `the first real score is no change from the placeholder`() {
        fun point(s: ThesisMonitorSnapshotView) = SnapshotPoint("JPM", now.toEpochMilli(), s.state, s.score, 0.9, s.reportId)
        val delta = SnapshotDelta("JPM", point(real), point(placeholder))
        val row = buildBoardRows(BoardInputs(listOf("JPM"), listOf(real), deltas = mapOf("JPM" to delta), lastVisitAtMs = 1L), fmt, now).single()
        assertFalse(row.changed)
        assertEquals("Holds up · The latest numbers still support the story.", row.line2)
    }

    @Test
    fun `an unclear reading with a Deep Dive behind it still counts`() {
        assertTrue(real.copy(state = "unresolved", score = 0.4).isReading())
        assertFalse(real.copy(state = "unresolved", score = 0.0).isReading())
    }

    @Test
    fun `server reasons lose their analyst words and other sentences stay`() {
        // A check without an answer gives no reason either: the server's three sentences and the older one.
        NamesCopy.REASONS_WITHOUT_ANSWER.forEach { assertNull(plainReason(it)) }
        assertEquals(
            "A warning line was crossed recently, and 2 new events arrived since your Deep Dive.",
            plainReason("A kill switch fired recently, and 2 new events arrived since your Deep Dive."),
        )
        assertEquals("Services carry margins.", plainReason(" Services carry margins. "))
        // What the server writes now (`storyReason` in supabase/functions/_lib/words.ts) is what the app says itself.
        assertEquals("The latest numbers still support the story.", Words.thesisStateMeans("intact"))
        assertEquals("The latest numbers support the story better than before.", Words.thesisStateMeans("improved"))
        assertEquals("The latest numbers support the story less than before.", Words.thesisStateMeans("weakened"))
        assertEquals("Some facts support the story and some speak against it.", NamesCopy.REASON_BOTH_WAYS)
        assertNull(plainReason(" "))
    }

    @Test
    fun `a missing change says why`() {
        assertEquals("Not available yet", missingChange(5.0, null))
        assertEquals("Not reported", missingChange(null, 5.0))
        assertEquals("Does not apply", missingChange(5.0, 0.0))
    }

    @Test
    fun `the note on the company shows once, in its own box`() {
        val why = NoteTrailEntry(companyNoteKey("JPM"), "JPM", "Deposits are sticky.", "2026-11-20T10:00:00Z", null, null)
        val older = NoteTrailEntry("r1", "JPM", "On the report.", "2026-11-10T10:00:00Z", "FY2025", null)
        val both = NameDetailView(
            "JPM", null, null, null, listOf(why, older), emptyList(),
            listOf(ReportHistoryItem("r1", "j1", "deep_dive", "JPM", "2026-11-09T10:00:00Z")),
        )
        assertEquals("Deposits are sticky.", companyNote(both).text)
        assertEquals(listOf("r1"), reportNotes(both).map { it.reportId })
        // A link to the notes lands where the wanted, or the newest, note is.
        assertTrue(notesOpenAtWhy(both, null))
        assertFalse(notesOpenAtWhy(both, "r1"))
        assertTrue(notesOpenAtWhy(both, companyNoteKey("JPM")))
        assertFalse(notesOpenAtWhy(both.copy(notesTrail = listOf(older)), null))
        // With no note at all the box still has its key to save under.
        assertEquals(companyNoteKey("JPM"), companyNote(both.copy(notesTrail = listOf(older))).reportId)
        assertTrue(notesOpenAtWhy(both.copy(notesTrail = emptyList(), reports = emptyList()), null))
    }

    @Test
    fun `a company is called what people call it`() {
        assertEquals("Apple", CompanyCopy.shortName("Apple Inc.", "AAPL"))
        assertEquals("JPMorgan Chase", CompanyCopy.shortName("JPMorgan Chase & Co.", "JPM"))
        assertEquals("Amazon.com", CompanyCopy.shortName("Amazon.com, Inc.", "AMZN"))
        assertEquals("Costco Wholesale", CompanyCopy.shortName("Costco Wholesale Corporation", "COST"))
        assertEquals("Visa", CompanyCopy.shortName("Visa", "V"))
        assertEquals("JPM", CompanyCopy.shortName(null, "JPM"))
        assertEquals("IBM", CompanyCopy.shortName("International Business Machines Corp", "IBM"))
    }

    @Test
    fun `a narrow row counts its new alerts in words`() {
        assertEquals("1 new alert · Holds up", NamesCopy.withNewAlerts(1, "Holds up"))
        assertEquals("2 new alerts", NamesCopy.withNewAlerts(2, null))
    }

    @Test
    fun aCheckWithoutAnAnswerHasNoLabel() {
        assertNull(stateWordOf("unresolved"))
        assertNull(Words.thesisStateMeans("unresolved"))
        assertEquals("Score 72", NamesCopy.stateLine(stateWordOf("unresolved"), "Score 72"))
        assertEquals("Holds up · Score 72", NamesCopy.stateLine(stateWordOf("intact"), "Score 72"))
        assertEquals(NamesCopy.NO_REPORT, stateWordOf(null))
        val unanswered = real.copy(state = "unresolved", score = 0.35, reason = "The Deep Dive is too old to say if the story still holds up.")
        val row = buildBoardRows(BoardInputs(listOf("JPM"), listOf(unanswered)), fmt, now).single()
        assertNull(row.stateWord)
        assertEquals("", row.line2)
    }
}
