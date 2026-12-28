package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.AutopsyMoment
import com.thesis.mobile.model.AutopsyMoved
import com.thesis.mobile.model.AutopsyPath
import com.thesis.mobile.model.AutopsyPrice
import com.thesis.mobile.model.CompanyAutopsyParser
import com.thesis.mobile.model.MonthPriceView
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.SharePurchase
import com.thesis.mobile.model.moments
import com.thesis.mobile.ui.copy.AutopsyCopy
import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class AutopsyModelTest {
    private val today = LocalDate.of(2026, 12, 27)
    private fun day(text: String) = LocalDate.parse(text)

    private val answer = """
        {"data":{"ticker":"nke","company":"Nike","days":["2025-06-02","2025-01-02","x"],
         "purchase":{"bought_on":"2025-01-02","paid":null,"reason":"","reason_on":null,"price_now":36.5,"price_now_on":"2026-12-01"},
         "autopsy":{"verdict":{"kind":"business","headline":"It was mostly the business.","text":"Text."},
          "price":{"from":{"on":"2024-12-31","price":75.67,"by":"sec"},"to":{"on":"2026-12-01","price":36.5,"by":"you"},"change":-51.8,
           "points":[["2024-11-29",78.8],["bad",1],["2024-12-31",75.67],["2025-01-31",76.9]]},
          "moved":null,"currency":"USD","known_then":{"period":"2025-Q1","period_end":"2024-08-31","filed":"2024-10-07"},"known_now":null,
          "numbers":[{"key":"sales","label":"Sales","unit":"money","then":50012000000,"now":null,"change":"","good":null},
                     {"key":"new","label":"New","unit":"later","then":1,"now":2,"change":"","good":true}],
          "signs":[{"key":"sales","title":"Sales were falling","then":{"on":true,"text":"Sales fell 10% in a year"},"now":{"on":null,"text":""},"came_on":null},
                   {"key":"cash","title":"Profit did not arrive as cash","then":{"on":false,"text":"a"},"now":{"on":true,"text":"b"},"came_on":"2026-04-01"},
                   {"key":"debt","title":"Debt was high","then":{"on":false,"text":"a"},"now":{"on":true,"text":"b"},"came_on":"2026-04-01"}],
          "signs_then":{"on":1,"known":3},"reports":[{"period":"2025-Q2","filed":"2025-01-03"}],
          "events":[{"on":"2025-05-01","title":"News","url":"javascript:x","times":0}],"limits":["One.",""]},
         "story":null,"story_waiting":true,"prices":{"from":"2016-12-30","to":"2026-11-27"},"sec_unavailable":false}}
    """

    @Test fun readsTheAnswerAndLeavesOutWhatItCannotShow() {
        val view = CompanyAutopsyParser.parse(JSONObject(answer))!!
        assertEquals("NKE" to true, view.ticker to view.storyWaiting)
        assertEquals(36.5, view.purchase?.priceNow)
        assertEquals(listOf("2025-01-02", "2025-06-02"), view.days.map { it.toString() })
        assertNull(view.purchase?.paid)
        val a = view.autopsy!!
        assertEquals(3, a.price?.points?.size)
        assertEquals(listOf(false, true), listOf(a.price!!.from.typed, a.price!!.to.typed))
        assertEquals(listOf("Sales"), a.numbers.map { it.label })
        assertEquals(1 to 3, a.signsThen to a.signsKnown)
        assertNull(a.signs[0].now.on)
        assertNull(a.events.single().url)
        assertEquals(1, a.events.single().times)
        assertEquals(listOf("One."), a.limits)
        assertNull(a.knownNow)
        for (bad in listOf("{}", """{"data":{}}""")) assertNull(CompanyAutopsyParser.parse(JSONObject(bad)))
        assertNull(CompanyAutopsyParser.parse(JSONObject("""{"data":{"ticker":"A","autopsy":{"verdict":{}}}}"""))!!.autopsy)
    }

    @Test fun whatCameLaterStandsAfterThePurchaseByDay() {
        val moments = CompanyAutopsyParser.parse(JSONObject(answer))!!.autopsy!!.moments(day("2025-01-02"))
        assertEquals(listOf("2025-01-02", "2025-05-01", "2026-04-01"), moments.map { it.on.toString() })
        assertEquals(2, (moments.last() as AutopsyMoment.SignCame).signs.size)
    }

    @Test fun whatIsTypedBecomesAPurchase() {
        val typed = PurchaseInput("2", "1", "2025", paid = "\$75,67", now = "", reason = "  Shoes. ")
        assertEquals(PurchaseDraft(day("2025-01-02"), 75.67, "Shoes.", null), typed.draft(today))
        assertEquals(AutopsyCopy.BAD_DAY, typed.copy(day = "30", month = "2").dayProblem(today))
        assertEquals(AutopsyCopy.FUTURE, typed.copy(day = "28", month = "12", year = "2026").dayProblem(today))
        assertEquals(AutopsyCopy.TOO_EARLY, typed.copy(year = "2009").dayProblem(today))
        val taken = listOf(day("2025-01-02"))
        assertEquals(AutopsyCopy.TAKEN to null, typed.dayProblem(today, taken) to typed.draft(today, taken))
        // Still typing: no complaint yet, and nothing to send.
        assertNull(typed.copy(year = "202").dayProblem(today))
        assertNull(typed.copy(year = "202").draft(today))
        for (bad in listOf("0", "-5", "abc", "99999999")) assertEquals(AutopsyCopy.BAD_PRICE, typed.copy(paid = bad).paidProblem)
        assertNull(typed.copy(reason = "x".repeat(MAX_REASON + 1)).draft(today))
    }

    @Test fun aPriceWithTwoMeaningsIsAskedAboutAndNeverGuessed() {
        val typed = PurchaseInput("2", "1", "2025")
        val asks = mapOf(
            "1.250" to "Did you mean \$1,250 or \$1.25? Write 1250 or 1.25.",
            "1,250" to "Did you mean \$1,250 or \$1.25? Write 1250 or 1.25.",
            "\$ 1.250" to "Did you mean \$1,250 or \$1.25? Write 1250 or 1.25.",
            "150.500" to "Did you mean \$150,500 or \$150.50? Write 150500 or 150.5.",
            "1.000" to "Did you mean \$1,000 or \$1.00? Write 1000 or 1.",
            "1.234" to "Did you mean \$1,234 or \$1.234? Write 1234 or 1.2340."
        )
        asks.forEach { (text, question) ->
            assertEquals(question, typed.copy(paid = text).paidProblem)
            assertEquals(question, typed.copy(now = text).nowProblem)
            assertNull(text, typed.copy(paid = text).draft(today))
            assertNull(text, typed.copy(now = text).draft(today))
        }
        // What it asks for is taken, and so is every price with one meaning.
        val clear = mapOf(
            "1250" to 1250.0, "1.25" to 1.25, "1.2340" to 1.234, "1" to 1.0, "1,250.50" to 1250.5, "1.250,50" to 1250.5,
            "150.50" to 150.5, "150,50" to 150.5, "0.500" to 0.5, "1,250,000" to 1_250_000.0
        )
        clear.forEach { (text, price) -> assertEquals(text, price, typed.copy(paid = text).draft(today)!!.paid!!, 0.0) }
    }

    @Test fun aSavedPriceIsNeverAskedAboutWhenThePurchaseIsOpenedAgain() {
        for (price in listOf(1.234, 1250.0, 1.25, 150.5, 12.345, 0.125, 1234.567, 999_999.0)) {
            val saved = SharePurchase(day("2025-01-02"), paid = price, reason = "", priceNow = price)
            assertEquals("$price", PurchaseDraft(day("2025-01-02"), price, "", price), PurchaseInput.of(saved).draft(today))
        }
    }

    @Test fun aSavedPurchaseComesBackAsItCanBeTyped() {
        val saved = SharePurchase(day("2025-01-02"), paid = 1234.5, reason = "A", priceNow = 0.0125)
        val input = PurchaseInput.of(saved)
        assertEquals(listOf("2", "1", "2025", "1,234.50", "0.0125", "A"), listOf(input.day, input.month, input.year, input.paid, input.now, input.reason))
        assertEquals(PurchaseDraft(day("2025-01-02"), 1234.5, "A", 0.0125), input.draft(today))
    }

    private val path = AutopsyPath(
        AutopsyPrice(day("2024-12-31"), 75.67, false), AutopsyPrice(day("2025-03-31"), 37.32, false), -50.7,
        listOf("2024-11-29" to 78.8, "2024-12-31" to 75.67, "2025-01-31" to 76.9, "2025-03-31" to 37.32).map { (on, price) -> MonthPriceView(day(on), price) },
    )

    @Test fun thePartsOfThePriceAddUp() {
        val parts = priceParts(path, AutopsyMoved(false, 45.32, -40.1, -17.6))
        assertEquals(listOf("\$75.67", "−\$30.35", "−\$8.00", "\$37.32"), parts.map { it.text })
        assertEquals(parts[1].to, parts[2].from, 0.0)
    }

    @Test fun thePriceLineIsCutAtThePurchase() {
        val line = autopsyLine(path, day("2025-01-02"))
        assertEquals(listOf("2024-11-29", "2025-01-02"), line.before.map { it.first.toString() })
        assertEquals(listOf("2025-01-02", "2025-01-31", "2025-03-31"), line.after.map { it.first.toString() })
        // Bought before the first price there is: the line starts at the purchase.
        assertNotNull(autopsyLine(path, day("2024-11-01")).first)
        assertEquals(day("2024-11-01"), autopsyLine(path, day("2024-11-01")).first)
    }

    @Test fun missingMonthsAreAPieceOfTheirOwn() {
        val points = listOf("2025-01-31", "2025-02-28", "2026-06-29", "2026-07-28").map { day(it) to 1.0 }
        assertEquals(listOf(false to 2, true to 2, false to 2), pieces(points).map { (gap, part) -> gap to part.size })
    }

    @Test fun theBodySaysWhichPurchaseItReplaces() {
        val draft = PurchaseDraft(day("2025-01-02"), null, "", 37.0)
        assertEquals("2024-12-30", CompanyAutopsyParser.body(draft, day("2024-12-30")).getString("replaces"))
        val more = CompanyAutopsyParser.body(draft, null)
        assertEquals(listOf(true, true, 37.0), listOf(more.isNull("replaces"), more.isNull("paid"), more.getDouble("price_now")))
    }
}
