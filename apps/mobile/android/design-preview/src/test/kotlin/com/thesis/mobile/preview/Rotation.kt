package com.thesis.mobile.preview

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.runtime.saveable.SaveableStateRegistry
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.ComposeContentTestRule

/** Turning the phone in a test: the page is made again, with only what `rememberSaveable` kept. (Desktop has no StateRestorationTester.) */
class Rotation(private val rule: ComposeContentTestRule) {
    private var shows by mutableStateOf(true)
    private var registry by mutableStateOf(SaveableStateRegistry(null) { true })

    fun setContent(content: @Composable () -> Unit) = rule.setContent {
        if (shows) CompositionLocalProvider(LocalSaveableStateRegistry provides registry, content = content)
    }

    fun turn() {
        rule.runOnIdle {
            registry = SaveableStateRegistry(registry.performSave()) { true }
            shows = false
        }
        rule.runOnIdle { shows = true }
        rule.waitForIdle()
    }
}
