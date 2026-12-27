package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.thesis.mobile.model.RecoveryCode
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.DialogAction
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisDialog
import com.thesis.mobile.ui.components.ThesisTextField
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.OfflineCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.shell.RefusedNote
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * Settings > Your data on a new phone: what the code is for, this phone's recovery code behind a tap (it is the key to everything the person
 * saved), whether the phone's backup has it, and the way in for a code from another phone. [onUse] answers null when
 * the phone now uses the typed code, else what went wrong. When [leavesNotes] was that, their texts are shown to copy, and
 * the button becomes [onUseAnyway].
 */
@Composable
fun RecoveryCodeSection(
    code: String?,
    backedUp: Boolean,
    onUse: (typed: String, onResult: (error: String?) -> Unit) -> Unit,
    initiallyShown: Boolean = false,
    initiallyTyping: Boolean = false,
    leavesNotes: List<RefusedNote> = emptyList(),
    onUseAnyway: (typed: String, onResult: (error: String?) -> Unit) -> Unit = onUse,
) {
    val p = LocalThesisPalette.current
    val clipboard = LocalClipboardManager.current
    var shown by rememberSaveable { mutableStateOf(initiallyShown) }
    var copied by remember { mutableStateOf(false) }
    var typing by rememberSaveable { mutableStateOf(initiallyTyping) }
    var typed by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        Text(AccountCopy.CODE_WHAT, style = ThesisType.bodySmall, color = p.ink2)
        if (shown && code != null) {
            ThesisCard(title = AccountCopy.CODE_CARD_TITLE) {
                Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    SelectionContainer { Text(RecoveryCode.display(code), style = ThesisType.statValue, color = p.ink) }
                    Text(AccountCopy.CODE_CARD_BODY, style = ThesisType.bodySmall, color = p.ink2)
                }
            }
        }
        RowGroup {
            if (code != null) {
                row {
                    if (!shown) {
                        ActionRow(
                            icon = null,
                            title = AccountCopy.CODE_SHOW,
                            onClick = { shown = true },
                            caption = if (backedUp) AccountCopy.CODE_BACKED_UP else AccountCopy.CODE_NOT_BACKED_UP,
                        )
                    } else {
                        ActionRow(
                            icon = if (copied) ThesisIcons.Check else ThesisIcons.Copy,
                            title = if (copied) AccountCopy.CODE_COPIED else AccountCopy.CODE_COPY,
                            onClick = {
                                clipboard.setText(AnnotatedString(RecoveryCode.display(code)))
                                copied = true
                            },
                        )
                    }
                }
            }
            row {
                ActionRow(
                    icon = null,
                    title = AccountCopy.CODE_USE,
                    onClick = {
                        error = null
                        typed = ""
                        typing = true
                    },
                    caption = AccountCopy.CODE_USE_SUB,
                )
            }
        }
        Text(AccountCopy.CODE_NOT_INCLUDED, style = ThesisType.bodySmall, color = p.ink2)
    }

    if (typing) {
        // Only after a try from here: the list of an earlier one may be old.
        val left = leavesNotes.takeIf { error != null }.orEmpty()
        ThesisDialog(
            onDismissRequest = { if (!busy) typing = false },
            title = AccountCopy.CODE_USE_TITLE,
            confirm = DialogAction(
                label = when {
                    busy -> AccountCopy.CODE_USE_BUSY
                    left.isNotEmpty() -> OfflineCopy.CODE_USE_ANYWAY
                    else -> AccountCopy.CODE_USE_CONFIRM
                },
                enabled = !busy && RecoveryCode.normalize(typed) != null,
                onClick = {
                    val use = if (left.isNotEmpty()) onUseAnyway else onUse
                    busy = true
                    error = null
                    use(typed) { failure ->
                        busy = false
                        error = failure
                        if (failure == null) typing = false
                    }
                },
            ),
            dismiss = DialogAction(AccountCopy.DELETE_CANCEL, { typing = false }, enabled = !busy),
        ) {
            Text(AccountCopy.CODE_USE_BODY, style = ThesisType.body, color = p.ink2)
            ThesisTextField(
                value = typed,
                onValueChange = { typed = it },
                label = AccountCopy.CODE_FIELD,
                helper = RecoveryCode.count(typed).takeIf { it > 0 }?.let { AccountCopy.codeCount(it, RecoveryCode.LENGTH) },
                error = RecoveryCode.foreignSign(typed)?.let(AccountCopy::codeForeignSign),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Done,
                ),
            )
            error?.let { InlineBanner(text = it, tone = BannerTone.Error) }
            if (left.isNotEmpty()) LeftNotes(left)
        }
    }
}

/** The notes that can't be saved, each with its whole text. They scroll by themselves, so the buttons stay in view. */
@Composable
private fun LeftNotes(notes: List<RefusedNote>) {
    val p = LocalThesisPalette.current
    val clipboard = LocalClipboardManager.current
    var copied by remember(notes) { mutableStateOf<String?>(null) }
    Column(
        Modifier.heightIn(max = ThesisSpace.x5 * 3).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs),
    ) {
        notes.forEach { note ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(note.name, modifier = Modifier.weight(1f), style = ThesisType.label, color = p.ink)
                TextAction(if (copied == note.key) OfflineCopy.NOTE_COPIED else OfflineCopy.NOTE_COPY, {
                    clipboard.setText(AnnotatedString(note.text))
                    copied = note.key
                })
            }
            Text(if (note.tooLong) OfflineCopy.NOTE_TOO_LONG else OfflineCopy.NOTE_PAGE_GONE, style = ThesisType.caption, color = p.ink2)
            SelectionContainer { Text(note.text, style = ThesisType.bodySmall, color = p.ink) }
        }
    }
}
