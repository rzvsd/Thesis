package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.ReportViewMapper
import com.thesis.mobile.offline.OfflineJsonCodec
import com.thesis.mobile.ui.navigation.Destination
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WouldPayTest {

    private fun reading(seconds: Int, vararg shares: Float) = ReportReading().apply {
        shares.forEach(::onReadTo)
        onTick(seconds)
    }

    @Test
    fun `a fling to the end is not a read`() {
        assertFalse(reading(10, 1f).isFinished)
        assertTrue(reading(60, 0.4f, 1f).isFinished)
    }

    @Test
    fun `scrolled back up from the end, the reader is not disturbed`() {
        val back = reading(300, 1f, 0.3f)
        assertFalse(back.isFinished)
        assertTrue("asked once the report is left", back.wasRead)
    }

    @Test
    fun `a report left early was not read`() {
        assertFalse(reading(300, 0.2f).wasRead)
        assertFalse(reading(30, 0.7f).wasRead)
        assertTrue(reading(120, 0.7f).wasRead)
    }

    @Test
    fun `never about the sample or a report made with test data`() {
        fun report(id: String, more: String = "") = ReportViewMapper.mapAnalysisReport(JSONObject("""{"report_id":"$id","schema_version":"2.1"$more}"""))
        assertTrue(WouldPay.fits(report("4b1f")))
        assertFalse(WouldPay.fits(report("sample-aapl")))
        assertFalse(WouldPay.fits(report("4b1f", ""","test_data":true""")))
        val fixture = report("4b1f", ""","investment_memo":{"generation_mode":"deterministic_fixture"}""")
        assertFalse(WouldPay.fits(fixture))
        // The copy on the phone still knows.
        assertFalse(WouldPay.fits(OfflineJsonCodec.decodeDeepDiveReport(OfflineJsonCodec.encodeDeepDiveReport(fixture))!!))
        assertFalse("with a fact pack too", WouldPay.fits(report("4b1f", ""","test_data":true,"fact_pack":{"latest_filing":{"form":"10-K","period_label":"2026-FY"}}""")))
    }

    @Test
    fun `turning the phone in the middle of a report asks nothing`() {
        val nav = AppNavigator()
        val report = nav.push(Destination.Report("4b1f", "MSFT"))
        assertNull("the page went, the report is still open", WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = true))
        assertEquals(report.entryId, WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = false))
        // Something was opened over it.
        nav.push(Destination.Name("MSFT"))
        assertNull(WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = true))
    }

    @Test
    fun `after a report was left it stands under the page behind it, never under another report`() {
        val nav = AppNavigator()
        val report = nav.push(Destination.Report("4b1f", "MSFT"))
        nav.pop()
        assertEquals(nav.tabTop.entryId, WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = true))
        nav.openModal(Destination.You)
        assertNull(WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = true))
        nav.closeModals()
        nav.push(Destination.DeepDiveRunning("KO"))
        assertNull(WouldPay.entryToAsk(nav, report.entryId, "4b1f", left = true))
    }

    @Test
    fun `only a server that says sales are closed lets the question come`() {
        assertEquals(false, WouldPay.salesOpen(503, "sales_closed"))
        assertEquals(true, WouldPay.salesOpen(200, null))
        assertEquals(true, WouldPay.salesOpen(404, "no_numbers"))
        assertEquals(true, WouldPay.salesOpen(503, "sec_unavailable"))
        // Not known: not asked, and the one chance stays.
        assertNull(WouldPay.salesOpen(null, null))
        assertNull(WouldPay.salesOpen(503, null))
        assertNull(WouldPay.salesOpen(429, "rate_limited"))
        assertNull(WouldPay.salesOpen(404, null))
    }

    @Test
    fun `the answers are the server's codes`() {
        assertEquals(listOf("would_pay_yes", "would_pay_maybe", "would_pay_no"), WouldPayAnswer.entries.map { it.code })
    }
}
