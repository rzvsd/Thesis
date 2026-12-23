// Preview stand-in for the Android-only `WindowInsets.isImeVisible`: there is no on-screen keyboard here.
package androidx.compose.foundation.layout

val WindowInsets.Companion.isImeVisible: Boolean get() = false
