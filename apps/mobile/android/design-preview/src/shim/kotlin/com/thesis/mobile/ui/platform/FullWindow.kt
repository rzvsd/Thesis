// Preview implementation of app/.../ui/platform/FullWindow.kt (Android: an edge-to-edge dialog window with light bar
// icons). Same public API. A desktop render has no system bars.
package com.thesis.mobile.ui.platform

import androidx.compose.runtime.Composable
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

@Composable
fun DarkFullWindow(onClose: () -> Unit, content: @Composable () -> Unit) =
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false)) { content() }
