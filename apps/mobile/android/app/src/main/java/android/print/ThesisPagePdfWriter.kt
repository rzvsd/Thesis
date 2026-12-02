package android.print

import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import kotlin.coroutines.resume

/**
 * Writes a [PrintDocumentAdapter] (the report page's WebView adapter) straight to a PDF file, with no print dialog
 * (phone test D-05: Export PDF opened the system print dialog after ~26 s on the phone, while the classic view
 * shared a file). The page is laid out once at A4 with its print CSS, as the dialog's "Save as PDF" would.
 *
 * It lives in `android.print` because the SDK gives [PrintDocumentAdapter.LayoutResultCallback] and
 * [PrintDocumentAdapter.WriteResultCallback] package-private constructors. The caller falls back to the print
 * dialog when this returns false, so a device where it cannot run still exports. Main thread only.
 */
object ThesisPagePdfWriter {

    suspend fun write(adapter: PrintDocumentAdapter, output: File): Boolean {
        val attributes = PrintAttributes.Builder()
            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
            .setResolution(PrintAttributes.Resolution("thesis_pdf", "PDF", 600, 600))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
            .build()
        val cancel = CancellationSignal()
        return try {
            adapter.onStart()
            val laidOut = suspendCancellableCoroutine { cont ->
                cont.invokeOnCancellation { cancel.cancel() }
                adapter.onLayout(null, attributes, cancel, object : PrintDocumentAdapter.LayoutResultCallback() {
                    override fun onLayoutFinished(info: PrintDocumentInfo?, changed: Boolean) {
                        if (cont.isActive) cont.resume(true)
                    }

                    override fun onLayoutFailed(error: CharSequence?) {
                        if (cont.isActive) cont.resume(false)
                    }

                    override fun onLayoutCancelled() {
                        if (cont.isActive) cont.resume(false)
                    }
                }, Bundle())
            }
            if (!laidOut) return false
            output.parentFile?.mkdirs()
            val descriptor = ParcelFileDescriptor.open(
                output,
                ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE or ParcelFileDescriptor.MODE_READ_WRITE,
            )
            descriptor.use { fd ->
                suspendCancellableCoroutine { cont ->
                    cont.invokeOnCancellation { cancel.cancel() }
                    adapter.onWrite(arrayOf(PageRange.ALL_PAGES), fd, cancel, object : PrintDocumentAdapter.WriteResultCallback() {
                        override fun onWriteFinished(pages: Array<out PageRange>?) {
                            if (cont.isActive) cont.resume(true)
                        }

                        override fun onWriteFailed(error: CharSequence?) {
                            if (cont.isActive) cont.resume(false)
                        }

                        override fun onWriteCancelled() {
                            if (cont.isActive) cont.resume(false)
                        }
                    })
                }
            } && output.length() > 0
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            // A device whose framework refuses the callbacks (or a WebView that fails) uses the print dialog instead.
            false
        } finally {
            runCatching { adapter.onFinish() }
        }
    }
}
