package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.ui.screens.DeepDiveWebPolicy

/*
 * "Would you pay €9.99 for a Deep Dive like this?", asked once per phone, after a Deep Dive was really read. It sits in
 * a strip under the page, so it never covers a word. It is never asked again once it was asked, closed, or once the
 * server has asked money for a Deep Dive: from then on the price is a real one.
 */

/** The answer, as the server's feedback code. */
enum class WouldPayAnswer(val code: String) { Yes("would_pay_yes"), Maybe("would_pay_maybe"), No("would_pay_no") }

/** The question as it stands under the page [entryId]; it goes with that page. */
data class WouldPayAsk(val entryId: String, val reportId: String, val ticker: String?, val thanked: Boolean = false)

/** How one opening of a report went: the time it was in front, how far it was read, and where the reader is now. */
class ReportReading {
    var seconds: Int = 0
        private set
    var furthest: Float = 0f
        private set
    private var now: Float = 0f

    /** [share] of the report above the bottom of the screen, 1 at its end. */
    fun onReadTo(share: Float) {
        now = share
        furthest = maxOf(furthest, share)
    }

    fun onTick(seconds: Int) {
        this.seconds += seconds
    }

    /** At the end after some reading: a fling to the bottom is not a read. */
    val isFinished: Boolean get() = now >= END && seconds >= FINISHED_SECONDS

    /** Left before the end, but well into it. */
    val wasRead: Boolean get() = furthest >= END && seconds >= FINISHED_SECONDS ||
        furthest >= HALF && seconds >= LEFT_SECONDS

    private companion object {
        const val END = 0.98f
        const val HALF = 0.5f
        const val FINISHED_SECONDS = 60
        const val LEFT_SECONDS = 120
    }
}

object WouldPay {
    /** A real report of the server's: not the sample, not one made with test data. */
    fun fits(report: DeepDiveReportView): Boolean = !report.isTestData && DeepDiveWebPolicy.hasServerReportId(report.reportId)
}
