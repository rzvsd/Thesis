package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.ScenarioShockParser
import com.thesis.mobile.model.ScenarioStressTemplateView
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The size of a scenario's shock, as the server describes it. */
class StressTuneTest {
    private fun shock(extra: String = "") = ScenarioShockParser.parse(
        JSONObject(
            """{"question":"How much does the dollar rise?","note":"n","label":"{value}%","title":"Dollar rises {value}%",
               "min":1,"max":40,"step":1,"default":10$extra}""",
        ),
    )

    private val dollar = ScenarioStressTemplateView("usd", "Dollar rises 10%", "", "", true, "", "", shock())

    @Test
    fun theTitleAndTheLabelFollowTheSize() {
        assertEquals(10.0, shockSize(dollar, emptyMap())!!, 0.0)
        assertEquals("Dollar rises 10%", shockTitle(dollar, emptyMap()))
        assertEquals("Dollar rises 15%", shockTitle(dollar, mapOf("usd" to 15.0)))
        assertEquals("2.5%", dollar.shock!!.text(2.5))
        val plain = dollar.copy(title = "Rates stay high", shock = dollar.shock!!.copy(title = null))
        assertEquals("Rates stay high", shockTitle(plain, mapOf("usd" to 15.0)))
    }

    @Test
    fun aStoredSizeOutsideTheLimitsIsNotUsed() {
        assertEquals(10.0, shockSize(dollar, mapOf("usd" to 90.0))!!, 0.0)
    }

    @Test
    fun aServerWithoutSizesLeavesTheScenarioAsItWas() {
        val old = dollar.copy(shock = null)
        assertNull(shockSize(old, mapOf("usd" to 15.0)))
        assertEquals("Dollar rises 10%", shockTitle(old, mapOf("usd" to 15.0)))
        assertNull(ScenarioShockParser.parse(null))
        assertNull(ScenarioShockParser.parse(JSONObject("""{"question":"q","min":5,"max":5,"step":1,"default":5}""")))
        assertNull(ScenarioShockParser.parse(JSONObject("""{"question":"q","min":1}""")))
        assertNull(ScenarioShockParser.parse(JSONObject("""{"question":"q","title":null,"min":0,"max":5,"step":1,"default":5}"""))!!.title)
    }
}
