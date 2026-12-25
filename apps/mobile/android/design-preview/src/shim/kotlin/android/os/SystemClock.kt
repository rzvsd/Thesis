package android.os

/** Stand-in for Android's clock since boot: the preview needs only that it moves forward. */
object SystemClock {
    @JvmStatic
    fun uptimeMillis(): Long = System.nanoTime() / 1_000_000
}
