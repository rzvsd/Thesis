package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * Shown instead of the app when the server says this version is too old (`AppVersionGate`, DECISIONS D15): what
 * happened, that nothing is lost, and one button to the store. [onOpenStore] opens the app's page on Google Play
 * (an Intent; the caller owns it).
 */
@Composable
fun UpdateScreen(onOpenStore: () -> Unit) {
    val p = LocalThesisPalette.current
    Column(
        Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = ThesisSpace.gutter, vertical = ThesisSpace.x3),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = ThesisSpace.contentMaxWidth).fillMaxWidth()) {
            Text(
                AccountCopy.UPDATE_TITLE,
                modifier = Modifier.semantics { heading() },
                style = ThesisType.display,
                color = p.ink,
            )
            Spacer(Modifier.height(ThesisSpace.m))
            Text(AccountCopy.UPDATE_BODY, style = ThesisType.body, color = p.ink2)
            Spacer(Modifier.height(ThesisSpace.xxl))
            PrimaryButton(
                text = AccountCopy.UPDATE_BUTTON,
                onClick = onOpenStore,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
