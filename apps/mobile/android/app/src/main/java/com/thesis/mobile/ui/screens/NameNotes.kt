package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.model.companyNoteKey
import com.thesis.mobile.model.isCompanyNoteKey
import com.thesis.mobile.model.noteWords
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.NoteAutosave
import com.thesis.mobile.ui.components.NoteBlock
import com.thesis.mobile.ui.components.NoteEntry
import com.thesis.mobile.ui.components.NoteSaveState
import com.thesis.mobile.ui.components.NotesTrail
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.rememberNoteAutosave
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.shell.noteDraftAfter
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt

/*
 * The company page's two places for your own words: "Why this company?" (the one note on the company itself, kept
 * under `companyNoteKey`) and "Your notes" (one per Deep Dive). A note is only ever shown in one of them.
 */

/** Your note on the company itself; empty text when there is none. */
internal fun companyNote(detail: NameDetailView): NameNote =
    nameNotes(detail).firstOrNull { it.onCompany }
        ?: NameNote(companyNoteKey(detail.ticker), filing = null, atMs = null, text = "", verdict = null)

/** The notes trail without the note on the company, which "Why this company?" shows. */
internal fun reportNotes(detail: NameDetailView): List<NameNote> = nameNotes(detail).filterNot { it.onCompany }

/** The notes that can be written on screen: on the company of [detail] and its newest Deep Dive, and on the open [reportId]. */
internal fun openNoteKeys(detail: NameDetailView?, reportId: String?): Set<String> =
    setOfNotNull(detail?.let { companyNote(it).reportId }, detail?.let { reportNotes(it).firstOrNull()?.reportId }, reportId)

/**
 * Whether a link to your notes lands on "Why this company?": it names that note ([noteKey], a search hit), or it names
 * none and that note is the one you wrote last, or there is no Deep Dive to have a note on.
 */
internal fun notesOpenAtWhy(detail: NameDetailView, noteKey: String?): Boolean = when {
    noteKey != null -> isCompanyNoteKey(noteKey)
    reportNotes(detail).isEmpty() -> true
    else -> detail.notesTrail
        .filter { it.text.isNotBlank() && (it.ticker == null || it.ticker.trim().equals(detail.ticker.trim(), ignoreCase = true)) }
        .maxByOrNull { parseMs(it.updatedAt) ?: Long.MIN_VALUE }
        ?.let { isCompanyNoteKey(it.reportId) } == true
}

/** A note being written: its [text] and the save that follows it. */
@Stable
private class NoteDraft(state: MutableState<String>, val autosave: NoteAutosave) {
    var text by state
}

/**
 * The draft of [note]. It follows the stored note until the person types: a note that arrives (or changes on the
 * server) while the draft still equals the last stored text replaces it; an edit in progress is never overwritten, and
 * only gets the words another phone added.
 */
@Composable
private fun rememberNoteDraft(
    note: NameNote,
    onSaveNote: suspend (String, String) -> Boolean,
    onLeaveNote: (String, String) -> Unit,
): NoteDraft {
    val draft = rememberSaveable(note.reportId) { mutableStateOf(note.text) }
    var stored by rememberSaveable(note.reportId) { mutableStateOf(note.text) }
    val sent = remember(note.reportId) { ArrayDeque<String>() }
    // One autosave per note, seeded with the stored text, so showing a stored note never saves it again.
    val autosave = key(note.reportId) {
        rememberNoteAutosave(
            noteKey = note.reportId,
            text = draft.value,
            save = { text ->
                sent += text
                if (sent.size > SENT_KEPT) sent.removeFirst()
                onSaveNote(note.reportId, text)
            },
            onLeave = { text -> onLeaveNote(note.reportId, text) },
        )
    }
    // Synced in an effect, not during composition (rubric P1). A server text the draft follows becomes the
    // autosave's baseline in the same snapshot, so it is not saved straight back.
    LaunchedEffect(note.reportId, note.text) {
        if (note.text != stored) {
            noteDraftAfter(draft.value, stored, note.text, sent)?.let { next ->
                if (next == note.text) autosave.lastSaved = next
                draft.value = next
            }
            // Known once: when these words come back again later, another phone brought them back.
            val back = sent.indexOfFirst { it.trim() == note.text.trim() }
            if (back >= 0) repeat(back + 1) { sent.removeFirst() }
            stored = note.text
        }
    }
    return remember(draft, autosave) { NoteDraft(draft, autosave) }
}

/** How many of the texts given to be saved an editor remembers, to know them when they come back. */
private const val SENT_KEPT = 5

/**
 * "Why this company?": the person's own reason, always on the page, with or without a Deep Dive and whether the
 * company is followed or not (the server keeps the note by company). Empty, it asks and explains; written, it shows
 * the words with a way to change them. The editor stays open while a save has failed, so its "try again" is in view.
 */
@Composable
internal fun WhyThisCompany(
    ticker: String,
    note: NameNote,
    loading: Boolean,
    /** The note could not be read: no editor, as typing would replace the note the server has. */
    unread: Boolean,
    focus: Boolean,
    onRetry: () -> Unit,
    onSaveNote: suspend (String, String) -> Boolean,
    onLeaveNote: (String, String) -> Unit,
    onShareNote: ((String) -> Unit)?,
    links: NoteLinkTools? = null,
) {
    if (loading) {
        SkeletonCard()
        return
    }
    if (unread) {
        ThesisCard(title = Words.WHY_THIS_COMPANY) {
            Callout(CompanyCopy.NOTE_UNREAD)
            TextAction(CompanyCopy.TRY_AGAIN, onRetry)
        }
        return
    }
    val p = LocalThesisPalette.current
    val fmt = LocalFmt.current
    val clipboard = LocalClipboardManager.current
    val draft = rememberNoteDraft(note, onSaveNote, onLeaveNote)
    var editing by rememberSaveable(note.reportId) { mutableStateOf(focus) }
    if (editing || draft.autosave.state == NoteSaveState.Failed) {
        val editorFocus = remember { FocusRequester() }
        NoteBlock(
            value = draft.text,
            onValueChange = { draft.text = it },
            modifier = Modifier.focusRequester(editorFocus),
            saveState = draft.autosave.state,
            onRetry = draft.autosave::retry,
            onCopy = { clipboard.setText(AnnotatedString(draft.text)) }.takeIf { draft.text.isNotBlank() },
            onShare = onShareNote?.let { share -> { share("$ticker · ${Words.WHY_THIS_COMPANY}\n\n${draft.text}") } }?.takeIf { draft.text.isNotBlank() },
            eyebrow = Words.WHY_THIS_COMPANY,
        )
        if (links != null) {
            Spacer(Modifier.height(ThesisSpace.s))
            NoteCompanies(ticker, draft.text, links, { draft.text = it })
        }
        Spacer(Modifier.height(ThesisSpace.s))
        Text(CompanyCopy.WHY_SAVED, style = ThesisType.caption, color = p.muted)
        TextAction(CompanyCopy.WHY_DONE, { editing = false })
        // The text field takes focus as the editor opens, which also brings it into view.
        LaunchedEffect(Unit) { if (editing) runCatching { editorFocus.requestFocus() } }
        return
    }
    ThesisCard(title = Words.WHY_THIS_COMPANY) {
        if (draft.text.isBlank()) {
            Text(Words.THESIS_WRITE, style = ThesisType.bodySmall, color = p.ink2)
            SecondaryButton(CompanyCopy.WHY_WRITE, { editing = true })
        } else {
            Text(if (links != null) noteWords(draft.text) else draft.text, style = ThesisType.story, color = p.ink)
            note.atMs?.takeIf { note.text == draft.text }?.let { at ->
                val day = fmt.shortDate(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate())
                Text(CompanyCopy.whyWritten(day), style = ThesisType.caption, color = p.muted)
            }
            if (links != null) NoteCompanies(ticker, draft.text, links, { draft.text = it })
            TextAction(CompanyCopy.WHY_CHANGE, { editing = true })
        }
    }
}

/** Your notes (5.11 item 6): the trail, newest report first and editable; Carry forward when it has no note yet. */
@Composable
internal fun NotesSection(
    ticker: String,
    notes: List<NameNote>,
    loading: Boolean,
    focus: Boolean,
    focusKey: String?,
    onEntryPlaced: (Int) -> Unit,
    currentReportId: String?,
    onSaveNote: suspend (String, String) -> Boolean,
    onLeaveNote: (String, String) -> Unit,
    onShareNote: ((String) -> Unit)?,
    links: NoteLinkTools? = null,
) {
    val fmt = LocalFmt.current
    val zone = ZoneId.systemDefault()
    val clipboard = LocalClipboardManager.current
    val written = notes.count { it.text.isNotBlank() }
    // The conclusion is where the latest note sits (notes are newest report first).
    val lastWritten = notes.firstOrNull { it.text.isNotBlank() }
    SectionHeader(
        kicker = NamesCopy.NOTES_KICKER,
        headline = NamesCopy.notesHeadline(
            written = lastWritten != null,
            filing = lastWritten?.filing,
            date = lastWritten?.atMs?.let { fmt.shortDate(Instant.ofEpochMilli(it).atZone(zone).toLocalDate()) },
        ),
        deck = NamesCopy.notesDeck(written, notes.size),
    )
    Spacer(Modifier.height(ThesisSpace.l))
    if (loading) {
        SkeletonCard()
        return
    }
    val newest = notes.firstOrNull() ?: return
    val draft = rememberNoteDraft(newest, onSaveNote, onLeaveNote)
    val editorFocus = remember { FocusRequester() }
    var focused by rememberSaveable { mutableStateOf(false) }
    val entries = notes.mapIndexed { i, n ->
        NoteEntry(
            key = n.reportId,
            filing = n.filing ?: NamesCopy.DEEP_DIVE,
            date = n.atMs?.let { fmt.shortDate(Instant.ofEpochMilli(it).atZone(zone).toLocalDate()) } ?: Fmt.NOT_COMPUTED,
            text = if (i == 0) draft.text else n.text,
            // The Report card right above carries the current report's verdict (its title): not again here.
            verdict = n.verdict.takeUnless { i == 0 && n.reportId == currentReportId },
        )
    }
    // A note search hit's entry (focusKey): its top in the page is the trail's top plus the entry's top in the trail.
    var trailY by remember { mutableStateOf<Int?>(null) }
    var entryTop by remember { mutableStateOf<Int?>(null) }
    val entryY = trailY?.let { t -> entryTop?.let { t + it } }
    LaunchedEffect(entryY) { if (entryY != null) onEntryPlaced(entryY) }
    NotesTrail(
        entries = entries,
        modifier = Modifier.onPlaced { trailY = it.positionInParent().y.roundToInt() },
        focusKey = focusKey,
        onFocusPlaced = { top -> entryTop = top },
        onCarryForward = { draft.text = it.text },
        underOlder = { old -> if (links != null) NoteCompanies(ticker, old.text, links, onTextChange = null) },
    ) { entry ->
        key(entry.key) {
            NoteBlock(
                value = draft.text,
                onValueChange = { draft.text = it },
                // Focus lands on the block's first focus target, its text field, which brings itself into view.
                modifier = Modifier.focusRequester(editorFocus),
                // The entry's header right above names the filing and date.
                filing = null,
                saveState = draft.autosave.state,
                onRetry = draft.autosave::retry,
                onCopy = { clipboard.setText(AnnotatedString(draft.text)) }.takeIf { draft.text.isNotBlank() },
                onShare = onShareNote?.let { share -> { share("$ticker · ${entry.filing}\n\n${draft.text}") } }?.takeIf { draft.text.isNotBlank() },
            )
            if (links != null) NoteCompanies(ticker, draft.text, links, { draft.text = it })
        }
    }
    // Write a note (5.10 item 7): the newest note takes focus once, after the trail has arrived.
    LaunchedEffect(focus) {
        if (focus && !focused) {
            focused = true
            runCatching { editorFocus.requestFocus() }
        }
    }
}
