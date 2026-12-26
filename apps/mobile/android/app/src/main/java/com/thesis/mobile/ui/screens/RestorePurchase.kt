package com.thesis.mobile.ui.screens

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.DialogAction
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.ThesisDialog
import com.thesis.mobile.ui.components.ThesisTextField
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.shell.RestoreTry
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisType

/**
 * "Already bought it?" on the offer: a person who lost their recovery code types the order number of Google's receipt.
 * [attempt] says how the last try goes, and is null again once the purchase is theirs: then this closes. The number stays
 * in the field when it fails.
 */
@Composable
internal fun RestorePurchaseDialog(
    attempt: RestoreTry?,
    onRestore: (order: String) -> Unit,
    onDismiss: () -> Unit,
    initialOrder: String = "",
) {
    val p = LocalThesisPalette.current
    var order by rememberSaveable { mutableStateOf(initialOrder) }
    // An error from before this dialog was opened is not shown again.
    var sent by rememberSaveable { mutableStateOf(initialOrder.isNotEmpty()) }
    val busy = attempt?.isBusy == true
    // Only a try seen here can have worked: after the app was closed in the middle of one, the number is sent again.
    var seen by remember { mutableStateOf(false) }
    LaunchedEffect(attempt) {
        if (attempt != null) seen = true else if (sent && seen) onDismiss()
    }
    ThesisDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = DeepDiveOfferCopy.RESTORE,
        confirm = DialogAction(
            label = if (busy) DeepDiveOfferCopy.RESTORE_BUSY else DeepDiveOfferCopy.RESTORE_SEND,
            enabled = !busy && order.isNotBlank(),
            onClick = {
                onRestore(order)
                sent = true
            },
        ),
        dismiss = DialogAction(AccountCopy.DELETE_CANCEL, onDismiss, enabled = !busy),
    ) {
        Text(DeepDiveOfferCopy.RESTORE_BODY, style = ThesisType.body, color = p.ink2)
        ThesisTextField(
            value = order,
            onValueChange = { order = it },
            label = DeepDiveOfferCopy.RESTORE_FIELD,
            enabled = !busy,
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.Characters,
                autoCorrectEnabled = false,
                keyboardType = KeyboardType.Ascii,
                imeAction = ImeAction.Done,
            ),
        )
        attempt?.error?.takeIf { sent }?.let { InlineBanner(it, tone = BannerTone.Error) }
    }
}
