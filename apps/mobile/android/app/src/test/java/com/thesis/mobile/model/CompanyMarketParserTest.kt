package com.thesis.mobile.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanyMarketParserTest {
    private fun prices(inner: String) = CompanyPricesParser.parse(JSONObject("""{"data":{"ticker":"aapl","prices":$inner}}"""))

    @Test fun readsPricesAndProfit() {
        val view = prices(
            """{"points":[["2026-10-30",348.91],["2026-11-27",358.54]],"splits":[],
               "profit_now":{"times":39.9,"price":358.54,"eps":8.98},"profit_five_years_ago":"loss"}"""
        )!!
        assertEquals("AAPL", view.ticker)
        assertEquals(358.54, view.last.price, 0.0)
        assertEquals(PriceAgainstProfit.Times(39.9, 358.54, 8.98), view.profitNow)
        assertEquals(PriceAgainstProfit.Loss, view.profitFiveYearsAgo)
    }

    @Test fun noChartWithoutPrices() {
        assertNull(prices("null"))
        assertNull(prices("""{"points":[["2026-11-27",1]]}"""))
        assertNull(prices("""{"points":[["x",1],["2026-11-27",0],["2026-10-27",null]]}"""))
        assertNull(CompanyPricesParser.parse(JSONObject("{}")))
        assertNull(prices("""{"points":[["2026-10-30",3],["2026-11-27",4]],"profit_now":null}""")!!.profitNow)
    }

    @Test fun aWindowNeedsPricesFromItsStart() {
        val points = (0..30).joinToString(",") { i ->
            val month = 2024 * 12 + 4 + i
            "[\"${month / 12}-${"%02d".format(month % 12 + 1)}-27\",${100 + i}]"
        }
        val view = prices("""{"points":[$points]}""")!!
        assertEquals("2026-11-27", view.last.on.toString())
        assertEquals("2025-11-27", view.window(1)!!.first().on.toString())
        assertEquals(13, view.window(1)!!.size)
        assertNull(view.window(5))
    }

    @Test fun readsBossTrades() {
        val view = CompanyInsidersParser.parse(
            JSONObject(
                """{"data":{"ticker":"AAPL","enabled":true,"bought_times":0,"sold_times":3,"reading":true,"partial":false,
                "groups":[{"job":"Head of legal","side":"sold","times":3,"shares":300,"value":null,"planned_times":3,
                "last_on":"2026-12-22","url":"https://www.sec.gov/x"},
                {"job":"Board member","side":"bought","times":1,"shares":10,"value":50,"last_on":"2026-12-01","url":"https://evil.example/"},
                {"job":"","shares":1,"last_on":"2026-12-01"}]}}"""
            )
        )!!
        assertTrue(view.enabled && view.reading)
        assertEquals(listOf("Head of legal", "Board member"), view.groups.map { it.job })
        assertNull(view.groups[0].value)
        assertNull(view.groups[1].url)
        assertEquals(false, CompanyInsidersParser.parse(JSONObject("""{"data":{"ticker":"A","enabled":false}}"""))!!.enabled)
    }
}
