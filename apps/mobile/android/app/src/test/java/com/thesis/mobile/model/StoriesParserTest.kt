package com.thesis.mobile.model

import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StoriesParserTest {
    private fun story(more: String = "", ticker: String = "AAPL", week: String = "2026-12-27") =
        """{"id":"$ticker:$week","week":"$week","ticker":"$ticker","name":"Apple","headline":"A headline.","text":"A text."$more}"""

    private fun parse(vararg stories: String) =
        StoriesParser.parse(JSONObject("""{"data":{"next_on":"2027-01-03","companies":3,"new_field":1,"stories":[${stories.joinToString(",")}]}}"""))!!

    @Test
    fun aWholeStoryIsRead() {
        val view = parse(
            story(
                ""","figure":"28¢","bars":[{"label":"2022","value":-25.3,"text":"-25¢"},{"label":"2026","value":28,"text":"28¢"}],
                "source":{"title":"Yearly report (10-K)","url":"https://www.sec.gov/a","date":"2026-10-30"},"mood":"unknown"""",
            ),
        )
        assertEquals(LocalDate.of(2027, 1, 3), view.nextOn)
        assertEquals(3, view.companies)
        val s = view.stories.single()
        assertEquals("AAPL:2026-12-27", s.id)
        assertEquals("28¢", s.figure)
        assertEquals(listOf(StoryBarView("2022", -25.3, "-25¢"), StoryBarView("2026", 28.0, "28¢")), s.bars)
        assertEquals(StorySourceView("Yearly report (10-K)", "https://www.sec.gov/a", LocalDate.of(2026, 10, 30)), s.source)
    }

    @Test
    fun nullsAndMissingPartsAreFine() {
        val s = parse(story(""","figure":null,"bars":null,"source":{"title":"Yearly report (10-K)","url":null,"date":null}""")).stories.single()
        assertNull(s.figure)
        assertNull(s.bars)
        assertEquals(StorySourceView("Yearly report (10-K)", null, null), s.source)
        assertNull(parse(story()).stories.single().source)
    }

    @Test
    fun aBrokenStoryIsSkippedAndTheRestStays() {
        val view = parse(
            """{"id":"x"}""", "7", "null",
            """{"id":"a","week":"soon","ticker":"A","headline":"h","text":"t"}""",
            """{"id":"b","week":"2026-12-27","ticker":"B","headline":" ","text":"t"}""",
            story(), story(),
        )
        assertEquals(listOf("AAPL:2026-12-27"), view.stories.map { it.id })
    }

    @Test
    fun barsAreAllThereOrNotAtAll() {
        fun bars(rows: String) = parse(story(""","bars":[$rows]""")).stories.single().bars
        val one = """{"label":"2022","value":1,"text":"1"}"""
        assertNull(bars(one))
        assertNull(bars(List(6) { one }.joinToString(",")))
        assertNull(bars("""$one,{"label":"2023","value":null,"text":"2"},$one"""))
        assertNull(bars("""$one,{"label":"2023","value":"many","text":"2"}"""))
        assertEquals(2, bars("$one,$one")?.size)
    }

    @Test
    fun onlyAnHttpsLinkIsKept() {
        assertNull(parse(story(""","source":{"title":"T","url":"javascript:alert(1)","date":"x"}""")).stories.single().source?.url)
    }

    @Test
    fun theNewestWeekComesFirstAndAWeekKeepsItsOrder() {
        val view = parse(story(week = "2026-12-20"), story(ticker = "MSFT"), story(ticker = "AAPL"))
        assertEquals(listOf("MSFT:2026-12-27", "AAPL:2026-12-27", "AAPL:2026-12-20"), view.stories.map { it.id })
    }

    @Test
    fun anotherAnswerIsNone() {
        assertNull(StoriesParser.parse(null))
        assertNull(StoriesParser.parse(JSONObject("{}")))
        assertNull(StoriesParser.parse(JSONObject("""{"data":{"companies":2}}""")))
    }
}
