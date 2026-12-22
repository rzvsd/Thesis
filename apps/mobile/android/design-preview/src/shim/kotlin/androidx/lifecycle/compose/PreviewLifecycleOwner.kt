package androidx.lifecycle.compose

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleObserver
import androidx.lifecycle.LifecycleOwner

private object PreviewOwner : LifecycleOwner {
    override val lifecycle = object : Lifecycle() {
        override fun addObserver(observer: LifecycleObserver) = Unit
        override fun removeObserver(observer: LifecycleObserver) = Unit
    }
}

val LocalLifecycleOwner = staticCompositionLocalOf<LifecycleOwner> { PreviewOwner }
