package com.thesis.mobile.model

import com.thesis.mobile.ui.copy.WhatChangedCopy
import com.thesis.mobile.ui.today.newerReports
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WhatChangedParserTest {
    /** The example of docs/rebuild/contract.md. */
    private val apple = """{"data":{"ticker":"AAPL","company":"Apple","update":{
        "before":{"period":"2026-Q2","report_id":"r-1","got_at":"2026-09-14T09:12:00Z","paid":true},
        "after":{"period":"2026-Q3","filed":"2026-11-02","report_id":null},
        "changes":[{"key":"cash","tone":"better","text":"Cash generation improved."},
          {"key":"new","tone":"a_new_one","text":"Left out."},
          {"key":"new_warnings","tone":"warning","text":"A new warning sign appeared."}],
        "product":"deep_dive_update_quarter","available":true},"sec_unavailable":false}}"""

    private fun parse(raw: String = apple) = WhatChangedParser.parse(JSONObject(raw))

    @Test fun readsTheAnswerOfTheServer() {
        assertEquals(
            WhatChangedView(
                "AAPL", "Apple", "2026-Q2", "r-1", "2026-09-14T09:12:00Z", true, "2026-Q3", "2026-11-02", null,
                listOf(
                    CompanyChange(ChangeTone.Better, "Cash generation improved."),
                    CompanyChange(ChangeTone.Warning, "A new warning sign appeared."),
                ),
                DeepDiveProduct.QuarterUpdate, true,
            ),
            parse(),
        )
    }

    @Test fun nothingNewerIsNoView() {
        assertNull(parse("""{"data":{"ticker":"AAPL","update":null}}"""))
        assertNull(parse("{}"))
        assertNull(WhatChangedParser.parse(null))
        assertNull(parse(apple.replace("2026-Q3", "soon")))
    }

    @Test fun whatCannotBeComparedIsNotNothing() {
        val start = apple.indexOf("\"changes\":[")
        val end = apple.indexOf("],", start) + 1
        assertNull(parse(apple.replaceRange(start, end, "\"changes\":null"))!!.changes)
        assertEquals(emptyList<CompanyChange>(), parse(apple.replaceRange(start, end, "\"changes\":[]"))!!.changes)
        assertNull(parse(apple.replace("\"deep_dive_update_quarter\"", "null"))!!.product)
    }

    private fun dive(id: String, period: String?, ticker: String = "AAPL") = ReportHistoryItem(id, "j", "deep_dive", ticker, "2026-11-03", period)

    @Test fun itGoesOnceTheNewerDeepDiveIsThere() {
        val view = parse()!!
        assertTrue(view.fits(listOf(dive("r-1", "2026-Q2"))))
        assertFalse(view.fits(listOf(dive("r-1", "2026-Q2"), dive("r-2", "2026-Q3"))))
        assertTrue(view.copy(afterReportId = "r-2").fits(listOf(dive("r-1", "2026-Q2"), dive("r-2", "2026-Q3"))))
        // Another ID on this phone.
        assertFalse(view.fits(listOf(dive("x", "2026-Q2"))))
    }

    @Test fun aYearIsNotComparedWithAQuarter() {
        val view = parse()!!
        assertTrue(view.isLikeForLike)
        assertFalse(view.copy(after = "2026-FY").isLikeForLike)
    }

    @Test fun todayTellsTheOnesWithMostChangesAndForgetsTheOnesYouHave() {
        fun company(ticker: String, changes: Int?) = TodayCompanyView(ticker, ticker, newerReport = TodayNewerReport("2026-Q3", changes))
        val lines = newerReports(
            listOf(TodayCompanyView("MSFT", "Microsoft"), company("KO", null), company("NKE", 1), company("AAPL", 3), company("F", 5)),
            listOf(dive("r-9", "2026-Q3", "F")),
        )
        assertEquals(listOf("AAPL", "NKE"), lines.map { it.ticker })
        assertEquals("AAPL Q3 2026 is out", lines[0].title)
        assertEquals("Three things changed since your last Deep Dive.", lines[0].says)
    }

    @Test fun theWordsCount() {
        assertEquals("A newer report is out since your last Deep Dive.", WhatChangedCopy.headline(null))
        assertEquals("Nothing big changed since your last Deep Dive.", WhatChangedCopy.headline(0))
        assertEquals("One thing changed since your last Deep Dive.", WhatChangedCopy.headline(1))
        assertEquals("Two things changed from Q2 2026 to Q3 2026.", WhatChangedCopy.between(parse()!!))
        assertEquals("Update my analysis · €4.99", WhatChangedCopy.update("€4.99"))
    }
}
