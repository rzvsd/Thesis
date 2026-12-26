package com.thesis.mobile.ui.screens

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisType

/**
 * "Already bought it?" on the offer: a person who lost their recovery code types the order number of Google's receipt.
 * [onRestore] answers null once the purchase is theirs (the Deep Dive then starts, and this goes with the offer), else
 * what went wrong, in words. The number stays in the field when it fails.
 */
@Composable
internal fun RestorePurchaseDialog(
    onRestore: (order: String, onResult: (error: String?) -> Unit) -> Unit,
    onDismiss: () -> Unit,
    initialOrder: String = "",
    initialError: String? = null,
) {
    val p = LocalThesisPalette.current
    var order by rememberSaveable { mutableStateOf(initialOrder) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(initialError) }
    ThesisDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = DeepDiveOfferCopy.RESTORE,
        confirm = DialogAction(
            label = if (busy) DeepDiveOfferCopy.RESTORE_BUSY else DeepDiveOfferCopy.RESTORE_SEND,
            enabled = !busy && order.isNotBlank(),
            onClick = {
                busy = true
                error = null
                onRestore(order) { failure ->
                    busy = false
                    error = failure
                    if (failure == null) onDismiss()
                }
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
        error?.let { InlineBanner(it, tone = BannerTone.Error) }
    }
}
