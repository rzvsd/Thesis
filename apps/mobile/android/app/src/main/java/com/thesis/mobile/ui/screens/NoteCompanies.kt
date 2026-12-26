package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.linkedCompanies
import com.thesis.mobile.model.noteWords
import com.thesis.mobile.model.notesNaming
import com.thesis.mobile.model.tickerKey
import com.thesis.mobile.model.withCompany
import com.thesis.mobile.model.withoutCompany
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.NoteCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/*
 * One note about several companies (model/NoteLinks.kt): the companies under a note, and on a company's page the
 * notes written on others that name it.
 */

/** What a note needs to name other companies: the app's search, the names it knows, every note, and the ways out. */
class NoteLinkTools(
    val search: TickerSearch,
    val watchlist: List<String>,
    val companyNames: Map<String, String>,
    val allNotes: List<NoteTrailEntry>,
    val onOpenCompany: (ticker: String) -> Unit,
    val onOpenNote: (ticker: String, noteKey: String) -> Unit,
) {
    fun nameOf(ticker: String): String = CompanyCopy.shortName(companyNames[ticker], ticker)
}

/**
 * The other companies the note [text] on [own] is about. A tap opens that company; with [onTextChange] the person can
 * add one or take one out, which changes the note itself.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun NoteCompanies(
    own: String,
    text: String,
    tools: NoteLinkTools,
    onTextChange: ((String) -> Unit)?,
    modifier: Modifier = Modifier,
    /** The company whose page this is on, when that is not [own]: it needs no way to itself. */
    here: String? = null,
) {
    val linked = remember(text, own, here) { linkedCompanies(text, own).filter { it != here?.let(::tickerKey) } }
    // An empty note has nothing to link yet.
    if (linked.isEmpty() && (onTextChange == null || text.isBlank())) return
    val p = LocalThesisPalette.current
    var changing by rememberSaveable(own) { mutableStateOf(false) }
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs)) {
        if (linked.isNotEmpty()) {
            Text(NoteCopy.ALSO_ABOUT, style = ThesisType.caption, color = p.muted)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                linked.forEach { ticker ->
                    val name = tools.nameOf(ticker)
                    val says = if (changing) NoteCopy.takeOut(name) else NoteCopy.open(name)
                    ThesisChip(
                        label = name,
                        selected = false,
                        onClick = {
                            if (changing) onTextChange?.invoke(withoutCompany(text, ticker)) else tools.onOpenCompany(ticker)
                        },
                        modifier = Modifier.semantics { contentDescription = says },
                        leadingIcon = ThesisIcons.Small.Close.takeIf { changing },
                        role = Role.Button,
                    )
                }
            }
        }
        if (onTextChange == null) return@Column
        if (changing) {
            CompanyField(
                label = NoteCopy.ADD_COMPANY,
                actionLabel = NoteCopy.ADD,
                how = NoteCopy.ADD_HOW,
                search = tools.search,
                watchlist = tools.watchlist.filter { tickerKey(it) != tickerKey(own) },
                companyNames = tools.companyNames,
                onPick = { ticker, _ -> if (tickerKey(ticker) != tickerKey(own)) onTextChange(withCompany(text, ticker)) },
            )
            TextAction(CompanyCopy.WHY_DONE, { changing = false })
        } else {
            TextAction(if (linked.isEmpty()) NoteCopy.ADD_COMPANY else NoteCopy.CHANGE_COMPANIES, { changing = true })
        }
    }
}

/** The notes written on other companies that name [ticker]: each says whose it is and opens there. */
@Composable
internal fun NotesFromOthers(ticker: String, tools: NoteLinkTools) {
    val notes = remember(tools.allNotes, ticker) { notesNaming(tools.allNotes, ticker) }
    val p = LocalThesisPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        notes.forEach { note ->
            val from = note.ticker?.trim()?.uppercase() ?: return@forEach
            ThesisCard(title = NoteCopy.fromNoteOn(tools.nameOf(from))) {
                Text(
                    noteWords(note.text),
                    style = ThesisType.story,
                    color = p.ink,
                    maxLines = LINKED_NOTE_LINES,
                    overflow = TextOverflow.Ellipsis,
                )
                NoteCompanies(from, note.text, tools, onTextChange = null, here = ticker)
                TextAction(NoteCopy.OPEN_NOTE, { tools.onOpenNote(from, note.reportId) })
            }
        }
    }
}

private const val LINKED_NOTE_LINES = 6
