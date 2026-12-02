package android.print

import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

/**
 * Writes a [PrintDocumentAdapter] (the report page's WebView adapter) straight to a PDF file, with no print dialog
 * (phone test D-05: Export PDF opened the system print dialog after ~26 s on the phone, while the classic view
 * shared a file). The page is laid out once at A4 with its print CSS, as the dialog's "Save as PDF" would.
 *
 * It lives in `android.print` because the SDK gives [PrintDocumentAdapter.LayoutResultCallback] and
 * [PrintDocumentAdapter.WriteResultCallback] package-private constructors. The caller falls back to the print
 * dialog when this returns false (a refusal, a failure, or no answer within [STEP_TIMEOUT_MS]), so a device where
 * it cannot run still exports. Main thread only.
 */
object ThesisPagePdfWriter {

    private const val STEP_TIMEOUT_MS = 20_000L

    suspend fun write(adapter: PrintDocumentAdapter, output: File): Boolean {
        val attributes = PrintAttributes.Builder()
            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
            .setResolution(PrintAttributes.Resolution("thesis_pdf", "PDF", 600, 600))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
            .build()
        val cancel = CancellationSignal()
        var ok = false
        try {
            adapter.onStart()
            val laidOut = CompletableDeferred<Boolean>()
            adapter.onLayout(null, attributes, cancel, object : PrintDocumentAdapter.LayoutResultCallback() {
                override fun onLayoutFinished(info: PrintDocumentInfo?, changed: Boolean) {
                    laidOut.complete(true)
                }

                override fun onLayoutFailed(error: CharSequence?) {
                    laidOut.complete(false)
                }

                override fun onLayoutCancelled() {
                    laidOut.complete(false)
                }
            }, Bundle())
            if (withTimeoutOrNull(STEP_TIMEOUT_MS) { laidOut.await() } != true) {
                cancel.cancel()
                return false
            }
            output.parentFile?.mkdirs()
            val descriptor = ParcelFileDescriptor.open(
                output,
                ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE or ParcelFileDescriptor.MODE_READ_WRITE,
            )
            val written = CompletableDeferred<Boolean>()
            // The page writes to the descriptor on its own thread: it is closed only once the write has ended
            // (finished, failed or cancelled), never while the page may still be writing to it.
            val closeWhenDone = { result: Boolean ->
                runCatching { descriptor.close() }
                written.complete(result)
            }
            adapter.onWrite(arrayOf(PageRange.ALL_PAGES), descriptor, cancel, object : PrintDocumentAdapter.WriteResultCallback() {
                override fun onWriteFinished(pages: Array<out PageRange>?) {
                    closeWhenDone(true)
                }

                override fun onWriteFailed(error: CharSequence?) {
                    closeWhenDone(false)
                }

                override fun onWriteCancelled() {
                    closeWhenDone(false)
                }
            })
            val result = withTimeoutOrNull(STEP_TIMEOUT_MS) { written.await() }
            if (result == null) {
                // No answer: ask the page to stop; its cancel callback closes the descriptor.
                cancel.cancel()
                return false
            }
            ok = result && output.length() > 0
            return ok
        } catch (e: kotlinx.coroutines.CancellationException) {
            cancel.cancel()
            throw e
        } catch (e: Throwable) {
            // A device whose framework refuses the callbacks (or a WebView that fails) uses the print dialog instead.
            return false
        } finally {
            runCatching { adapter.onFinish() }
            if (!ok) runCatching { output.delete() }
        }
    }
}
