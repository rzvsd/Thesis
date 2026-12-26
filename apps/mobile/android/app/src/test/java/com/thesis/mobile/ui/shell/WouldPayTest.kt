package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.ReportViewMapper
import com.thesis.mobile.offline.OfflineJsonCodec
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun `the answers are the server's codes`() {
        assertEquals(listOf("would_pay_yes", "would_pay_maybe", "would_pay_no"), WouldPayAnswer.entries.map { it.code })
    }
}
