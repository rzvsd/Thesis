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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * Between Onboarding and the app, while this phone gets its ID (about a second, once): the brand and one line. When
 * it fails (usually no connection) the line says why and the button tries again. After "Delete my data" it confirms
 * the deletion and waits: a new start is the person's choice.
 */
@Composable
fun SetupScreen(state: SetupState, onContinue: () -> Unit) {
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
                when (state) {
                    SetupState.Working -> AccountCopy.BRAND
                    is SetupState.Failed -> AccountCopy.SETUP_FAILED_TITLE
                    SetupState.Deleted -> AccountCopy.SETUP_DELETED_TITLE
                },
                modifier = Modifier.semantics { heading() },
                style = ThesisType.display,
                color = p.ink,
            )
            Spacer(Modifier.height(ThesisSpace.m))
            Text(
                when (state) {
                    SetupState.Working -> AccountCopy.SETUP_WORKING
                    is SetupState.Failed -> state.message
                    SetupState.Deleted -> AccountCopy.SETUP_DELETED
                },
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style = ThesisType.body,
                color = p.ink2,
            )
            if (state != SetupState.Working) {
                Spacer(Modifier.height(ThesisSpace.xxl))
                PrimaryButton(
                    text = if (state == SetupState.Deleted) AccountCopy.SETUP_START_AGAIN else AccountCopy.SETUP_RETRY,
                    onClick = onContinue,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(ThesisSpace.l))
                Text(AccountCopy.HAVE_CODE_WHERE, style = ThesisType.bodySmall, color = p.ink2)
            }
        }
    }
}
