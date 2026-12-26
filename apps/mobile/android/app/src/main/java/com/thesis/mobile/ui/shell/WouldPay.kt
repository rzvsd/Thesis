package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.screens.DeepDiveWebPolicy

/*
 * "Would you pay €9.99 for a Deep Dive like this?", asked once per phone, after a Deep Dive was really read. It sits in
 * a strip under the page, so it never covers a word. It is never asked again once it was asked, closed, or once Deep
 * Dives are for sale: from then on the price is a real one. The server is asked about that first ([WouldPay.salesOpen]).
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

    /**
     * The page the question goes under, or null for not now. At its end that is the report itself. After the report was
     * [left] it is the page the person came back to, unless that is a report or a build of its own. A report that is
     * still open was not left: the phone was rotated, or something was opened over it.
     */
    fun entryToAsk(navigator: AppNavigator, entryId: String, reportId: String, left: Boolean): String? {
        if (navigator.modalStack.isNotEmpty()) return null
        val top = navigator.tabTop
        if (top.entryId == entryId) return entryId.takeUnless { left }
        val stillOpen = navigator.isOnAnyStack {
            it is Destination.Report && it.reportId == reportId || it is Destination.ReportClassic && it.reportId == reportId
        }
        val next = top.destination
        val ownPage = next is Destination.Report || next is Destination.ReportClassic || next is Destination.DeepDiveRunning
        return top.entryId.takeUnless { stillOpen || ownPage }
    }

    /**
     * Whether Deep Dives are for sale, by the server's answer to `GET /v1/purchases/deep-dive/:ticker` ([status] null: it
     * could not be reached). Null when the answer does not tell. The server looks at the numbers only while sales are
     * open, so an answer about those says open too.
     */
    fun salesOpen(status: Int?, code: String?): Boolean? = when {
        status == 503 && code == "sales_closed" -> false
        status == 200 || code == "no_numbers" || code == "sec_unavailable" -> true
        else -> null
    }
}
