package com.thesis.mobile.model

import com.thesis.mobile.ui.copy.BeforeBuyCopy
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BeforeYouBuyParserTest {
    /** The example of docs/rebuild/contract.md. */
    private val nvidia = """{"data":{"ticker":"NVDA","company":"Nvidia","currency":"USD","fiscal_year":2026,
        "period_end":"2026-01-25","tests":{"on":0,"unknown":0},"fact":{"kind":"largest_customer","percent":22,
        "percent_before":12,"period_end":"2026-01-25"},
        "questions":["strongest_argument","goods_and_bills","largest_customer"],"sec_unavailable":false}}"""

    @Test fun readsTheAnswerOfTheServer() {
        val view = BeforeYouBuyParser.parse(JSONObject(nvidia))!!
        assertEquals(
            BeforeYouBuyView(
                "NVDA", "Nvidia", 2026, "2026-01-25", 0, 0, 22, 12,
                listOf(DeepDiveQuestion.StrongestArgument, DeepDiveQuestion.GoodsAndBills, DeepDiveQuestion.LargestCustomer),
            ),
            view,
        )
    }

    @Test fun whatIsMissingOrNewIsLeftOut() {
        val bare = """{"data":{"ticker":"jpm","tests":{"on":9,"unknown":3},"fact":null,"questions":["which_light","a_new_one"]}}"""
        val view = BeforeYouBuyParser.parse(JSONObject(bare))!!
        assertEquals(listOf("JPM", 4, 0), listOf(view.company, view.failed, view.unknown))
        assertNull(view.customerPercent)
        assertEquals(listOf(DeepDiveQuestion.WhichLight), view.questions)
        assertNull(BeforeYouBuyParser.parse(JSONObject("""{"data":{"ticker":"X"}}""")))
        assertNull(BeforeYouBuyParser.parse(null))
    }

    @Test fun withoutAStrongArgumentTheHeadlineAsksNothing() {
        val view = BeforeYouBuyParser.parse(JSONObject(nvidia))!!
        assertEquals("So what could go wrong?", BeforeBuyCopy.headline(view).asks)
        assertNull(BeforeBuyCopy.headline(view.copy(questions = listOf(DeepDiveQuestion.LargestCustomer))).asks)
    }

    /** What the lights are about stands under them, so "none is on" is not read as "nothing is wrong". */
    @Test fun theLightsSayWhatTheyLookAt() {
        val view = BeforeYouBuyParser.parse(JSONObject(nvidia))!!
        assertNull(view.kind)
        for (unknown in 0..3) assertTrue(BeforeBuyCopy.lede(view.copy(unknown = unknown)).contains("not at debt"))
        assertEquals("None of the four warning lights is on.", BeforeBuyCopy.headline(view).says)
    }

    @Test fun aBankHasThreeTests() {
        val bank = """{"data":{"ticker":"JPM","kind":"bank","tests":{"on":0,"unknown":1},"fact":null,"questions":[]}}"""
        val view = BeforeYouBuyParser.parse(JSONObject(bank))!!
        assertEquals("bank", view.kind)
        val lede = BeforeBuyCopy.lede(view)
        assertTrue(lede, lede.startsWith("Three tests") && lede.endsWith("The fourth, on cash, is not used for a bank."))
        assertTrue(BeforeBuyCopy.lede(view.copy(unknown = 2)).endsWith("One of the three can’t be done with what it reports."))
    }

    @Test fun theWordsAreNoAdvice() {
        val view = BeforeYouBuyParser.parse(JSONObject(nvidia))!!
        val words = buildList {
            for (failed in 0..4) for (unknown in 0..4 - failed) view.copy(failed = failed, unknown = unknown).let {
                add(BeforeBuyCopy.headline(it).run { "$says $asks" })
                add(BeforeBuyCopy.lede(it))
                assertEquals(unknown == 4, BeforeBuyCopy.colours(it) == null)
                BeforeBuyCopy.colours(it)?.let(::add)
                DeepDiveQuestion.entries.forEach { q -> add(BeforeBuyCopy.question(q, "Nvidia", failed)) }
            }
            add(BeforeBuyCopy.customer("Nvidia", 22, 12))
        }.joinToString(" ")
        assertFalse(words, Regex("""\b(buy|sell|hold|avoid|should|cheap|risky|bearish)\b|!|—""", RegexOption.IGNORE_CASE).containsMatchIn(words))
    }
}
