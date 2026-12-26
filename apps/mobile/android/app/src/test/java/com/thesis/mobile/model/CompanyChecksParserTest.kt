package com.thesis.mobile.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanyChecksParserTest {

    private val answer = """
        {"data":{"ticker":"msft","checks":[
          {"id":"a","metric":"operating_margin","direction":"above","limit":40,"status":"holds","value":49.8,"period_end":"2026-09-30","basis":"quarter","previous_value":46.3,"previous_period_end":"2026-06-30"},
          {"id":"b","metric":"free_cash_flow","direction":"above","limit":70000,"status":"broken","value":67000,"period_end":"2026-09-30","basis":"twelve_months"},
          {"id":"c","metric":"gross_margin","direction":"below","limit":-2.5,"status":"not_reported","value":null,"period_end":null,"basis":null},
          {"id":"d","metric":"debt","direction":"below","limit":10,"status":"holds","value":3}],
        "metrics":[
          {"metric":"sales_growth","unit":"percent","value":18.4,"period_end":"2026-09-30","basis":"quarter"},
          {"metric":"profit_growth","unit":"percent","value":null,"period_end":null,"basis":null},
          {"metric":"free_cash_flow","unit":"money","value":67000,"period_end":"2026-09-30","basis":"twelve_months"}],
        "currency":"USD","max_checks":5,"alerts":false}}
    """
    private val checks = CompanyChecksParser.parse(JSONObject(answer))!!

    @Test
    fun `reads each check with its state and newest number`() {
        assertEquals("MSFT", checks.ticker)
        assertEquals(listOf(CheckStatus.Holds, CheckStatus.Broken, CheckStatus.NotReported), checks.checks.map { it.status })
        assertEquals(CheckReading(49.8, "2026-09-30", CheckBasis.Quarter), checks.checks[0].reading)
        assertEquals(CheckBasis.TwelveMonths, checks.checks[1].reading?.basis)
        assertFalse(checks.alerts)
    }

    @Test
    fun `a missing number stays missing, never zero`() {
        assertNull(checks.checks[2].reading)
        assertNull(checks.readings[CheckMetric.ProfitGrowth])
        // Left out of the answer altogether.
        assertNull(checks.readings[CheckMetric.NetMargin])
        assertEquals(CheckMetric.entries, checks.readings.keys.toList())
    }

    @Test
    fun `a check without a number is not judged, whatever its state says`() {
        val odd = JSONObject("""{"data":{"ticker":"A","checks":[{"id":"x","metric":"net_margin","direction":"above","limit":1,"status":"holds","value":null}]}}""")
        assertEquals(CheckStatus.NotReported, CompanyChecksParser.parse(odd)!!.checks.single().status)
    }

    @Test
    fun `a check this version does not know is not shown, but goes back with every save`() {
        val debt = CheckDraft("d", "debt", "below", 10.0)
        assertEquals(listOf(debt), checks.unknown)
        assertTrue(debt in checks.without("a"))
        assertTrue(debt in checks.with(CheckDraft(null, "net_margin", "above", 20.0)))
    }

    @Test
    fun `a save holds the whole list, a changed check in its own place and a new one last`() {
        val changed = checks.with(CheckDraft("b", "free_cash_flow", "above", 60_000.0))
        assertEquals(listOf("a", "b", "c", "d"), changed.map { it.id })
        assertEquals(60_000.0, changed[1].limit, 0.0)
        val body = CompanyChecksParser.body(checks.with(CheckDraft(null, "net_margin", "above", 20.0))).getJSONArray("checks")
        assertEquals(5, body.length())
        assertFalse("a new check has no id", body.getJSONObject(3).has("id"))
        assertEquals("""{"checks":[]}""", CompanyChecksParser.body(emptyList()).toString())
    }

    @Test
    fun `newly broken only when it held one period earlier`() {
        fun parsed(previous: String) = CompanyChecksParser.parse(
            JSONObject("""{"data":{"ticker":"A","behind":true,"checks":[{"id":"x","metric":"net_margin","direction":"above","limit":20,"status":"broken","value":19.8,"period_end":"2026-09-30","basis":"quarter"$previous}]}}"""),
        )!!
        val held = parsed(""","previous_value":20,"previous_period_end":"2026-06-30"""").checks.single()
        assertEquals(CheckReading(20.0, "2026-06-30", CheckBasis.Quarter), held.previous)
        assertTrue("exactly on the line held", held.isNewlyBroken)
        assertFalse(parsed(""","previous_value":19.9""").checks.single().isNewlyBroken)
        assertFalse("nothing to compare with", parsed(""","previous_value":null""").checks.single().isNewlyBroken)
        assertFalse("still holds", checks.checks[0].isNewlyBroken)
        assertTrue(parsed("").behind)
        assertFalse("an older server does not say", checks.behind)
    }

    @Test
    fun `the same new line sent twice stays one, and a changed one that is gone becomes new`() {
        val again = checks.after(CheckChange.Put(CheckDraft(null, "operating_margin", "above", 45.0)))
        assertEquals(listOf("a", "b", "c", "d"), again.map { it.id })
        assertEquals(45.0, again.first().limit, 0.0)
        val gone = checks.after(CheckChange.Put(CheckDraft("removed", "net_margin", "above", 20.0)))
        assertEquals(listOf("a", "b", "c", null, "d"), gone.map { it.id })
        assertEquals(listOf("b", "c", "d"), checks.after(CheckChange.Remove("a")).map { it.id })
    }

    @Test
    fun `five is the most, also counting one that is not shown`() {
        assertFalse(checks.isFull)
        assertTrue(checks.copy(maxChecks = 4).isFull)
    }

    @Test
    fun `an answer without a ticker is no answer`() {
        assertNull(CompanyChecksParser.parse(JSONObject("{}")))
        assertNull(CompanyChecksParser.parse(null))
    }
}
