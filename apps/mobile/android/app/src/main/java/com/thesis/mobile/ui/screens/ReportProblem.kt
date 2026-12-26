package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.DialogAction
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.ThesisDialog
import com.thesis.mobile.ui.components.ThesisTextField
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** How many characters before the limit the field starts to count down. */
private const val COUNT_DOWN_FROM = 200

/** The field grows to this many times its one-line height, then scrolls. */
private const val FIELD_ROWS = 3

/**
 * Settings > Help and legal > Report a problem (DECISIONS D15): a row that opens a box to write to the people who
 * run Thesis. [onSend] answers null once the message is with the server, else what went wrong, in words. The text
 * stays in the box when sending fails, so nothing has to be typed twice.
 */
@Composable
fun ReportProblemRow(
    onSend: (text: String, onResult: (error: String?) -> Unit) -> Unit,
    initiallyOpen: Boolean = false,
    initialText: String = "",
) {
    val p = LocalThesisPalette.current
    var open by rememberSaveable { mutableStateOf(initiallyOpen) }
    var text by rememberSaveable { mutableStateOf(initialText) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    ActionRow(
        icon = null,
        title = AccountCopy.REPORT_PROBLEM,
        onClick = {
            error = null
            open = true
        },
        caption = AccountCopy.REPORT_PROBLEM_SUB,
    )

    if (open) {
        val left = AccountCopy.REPORT_PROBLEM_MAX - text.length
        ThesisDialog(
            onDismissRequest = { if (!busy) open = false },
            title = AccountCopy.REPORT_PROBLEM,
            confirm = DialogAction(
                label = if (busy) AccountCopy.REPORT_PROBLEM_BUSY else AccountCopy.REPORT_PROBLEM_SEND,
                enabled = !busy && text.isNotBlank(),
                onClick = {
                    busy = true
                    error = null
                    onSend(text) { failure ->
                        busy = false
                        error = failure
                        if (failure == null) {
                            text = ""
                            open = false
                        }
                    }
                },
            ),
            dismiss = DialogAction(AccountCopy.DELETE_CANCEL, { open = false }, enabled = !busy),
        ) {
            Text(AccountCopy.REPORT_PROBLEM_BODY, style = ThesisType.body, color = p.ink2)
            // The dialog does not scroll: a long message scrolls inside the field, so the buttons stay on screen.
            ThesisTextField(
                value = text,
                onValueChange = { text = it.take(AccountCopy.REPORT_PROBLEM_MAX) },
                label = AccountCopy.REPORT_PROBLEM_FIELD,
                modifier = Modifier.heightIn(max = ThesisSpace.fieldMinHeight * FIELD_ROWS),
                enabled = !busy,
                singleLine = false,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            )
            if (left <= COUNT_DOWN_FROM) {
                Text(AccountCopy.reportProblemLeft(left), style = ThesisType.caption, color = p.ink2)
            }
            error?.let { InlineBanner(text = it, tone = BannerTone.Error) }
        }
    }
}
