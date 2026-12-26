package com.thesis.mobile.ui.shell

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.tappableElement
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalViewConfiguration
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.theme.LocalThesisPalette

/** How much of the page shows through the strip under the phone's own buttons. */
private const val BUTTON_STRIP_ALPHA = 0.94f

/**
 * Whether a finger put down at [downMillis] is the second tap of the double tap that opened a page which arrived at
 * [arrivedMillis] (both on the uptime clock). [windowMillis] is the system's double tap time.
 */
internal fun isArrivalTap(downMillis: Long, arrivedMillis: Long, windowMillis: Long): Boolean =
    downMillis - arrivedMillis < windowMillis

/**
 * Drops the second tap of a double tap that opened this page: it was meant for the button before, not for what now
 * lies under the finger. Only the lift is taken, so a tap does nothing while a scroll that starts at once still works.
 */
@Composable
internal fun Modifier.ignoresArrivalTap(): Modifier {
    val window = LocalViewConfiguration.current.doubleTapTimeoutMillis
    val arrived = remember { SystemClock.uptimeMillis() }
    return pointerInput(arrived, window) {
        awaitPointerEventScope {
            val early = mutableSetOf<Long>()
            while (true) {
                awaitPointerEvent(PointerEventPass.Initial).changes.forEach { change ->
                    val id = change.id.value
                    if (change.pressed && !change.previousPressed && isArrivalTap(change.uptimeMillis, arrived, window)) early += id
                    if (change.changedToUp() && early.remove(id)) change.consume()
                }
            }
        }
    }
}

/**
 * The page's colour behind the phone's own back, home and recent buttons, so a row that scrolls there does not show
 * through them. Nothing with gesture navigation. A page over a bottom bar does not need it, and Today's story and a
 * report paint their own bottom edge.
 */
@Composable
internal fun BoxScope.ButtonStrip() {
    val density = LocalDensity.current
    Box(
        Modifier
            .align(Alignment.BottomCenter)
            .fillMaxWidth()
            // The raw inset: the page around this has already consumed it, so the inset size modifiers would give 0.
            .height(with(density) { WindowInsets.tappableElement.getBottom(this).toDp() })
            .background(LocalThesisPalette.current.bg.copy(alpha = BUTTON_STRIP_ALPHA))
    )
}

/** Whether [ButtonStrip] is drawn over the bottom edge of [destination]'s page. */
internal fun hasButtonStrip(destination: Destination, overBottomBar: Boolean): Boolean = !overBottomBar && when (destination) {
    Destination.TodayStory, Destination.CompanyStories, is Destination.Report, is Destination.ReportClassic -> false
    else -> true
}
