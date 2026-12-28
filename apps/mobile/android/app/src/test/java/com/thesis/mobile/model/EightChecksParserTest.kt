package com.thesis.mobile.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EightChecksParserTest {

    @Test
    fun `a board keeps scores, companies with too few numbers and the ones still to read`() {
        val board = EightChecksParser.parseBoard(
            JSONObject(
                """{"data":{
                  "NVDA":{"passed":6,"known":7,"fiscal_year":2026,"period_end":"2026-01-25","currency":"USD","checks":[
                    {"key":"sales_up","passed":true,"unit":"money","value":215,"before":130},
                    {"key":"margin_up","passed":null,"unit":"percent","value":null,"before":null}]},
                  "spcx":null},
                 "pending":["LLY"]}""",
            ),
        )
        val nvda = (board.scores.getValue("NVDA") as CompanyScore.Known).checks
        assertEquals(listOf(6, 7, 2026), listOf(nvda.passed, nvda.known, nvda.fiscalYear))
        assertEquals(EightCheckView("sales_up", true, "money", 215.0, 130.0), nvda.checks[0])
        assertNull(nvda.checks[1].passed)
        assertEquals(CompanyScore.TooFewNumbers, board.scores["SPCX"])
        assertEquals(listOf("LLY"), board.pending)
    }

    @Test
    fun `an answer that cannot be read is no score`() {
        assertTrue(EightChecksParser.parseBoard(null).scores.isEmpty())
        assertEquals(CompanyScore.TooFewNumbers, EightChecksParser.score(JSONObject("""{"passed":0}""")))
    }
}
