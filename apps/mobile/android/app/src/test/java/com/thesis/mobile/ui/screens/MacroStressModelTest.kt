package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import com.thesis.mobile.ui.copy.MacroStressCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.Tone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

class MacroStressModelTest {
    private val zone: ZoneId = ZoneId.of("UTC")
    private val clock: Clock = Clock.fixed(ZonedDateTime.of(2025, 11, 25, 9, 0, 0, 0, zone).toInstant(), zone)
    private val fmt = Fmt(clock, zone, is24h = true)

    private fun sub(id: String, score: Double?, raw: Double? = null, notes: String? = null, available: Boolean = true) =
        SentimentSubScoreView(
            inputName = id,
            provider = "official_macro",
            available = available,
            weight = 1.0,
            normalizedScore = score,
            rawValue = raw,
            notes = notes,
        )

    private fun snap(
        date: String,
        score: Double,
        subs: List<SentimentSubScoreView> = emptyList(),
        missing: List<String> = emptyList(),
        calculatedAt: String = "${date}T12:00:00Z",
    ) = SentimentSnapshotView(
        id = "s-$date",
        marketDate = date,
        score = score,
        label = "",
        subScores = subs,
        missingInputs = missing,
        calculatedAt = calculatedAt,
    )

    private fun build(history: List<SentimentSnapshotView>, range: Int = 30) =
        MacroStressModels.build(history.lastOrNull(), history, range, fmt)!!

    @Test
    fun `rising stress is Unfavourable and reads as a rise this week`() {
        val m = build(listOf(snap("2025-11-17", 40.0), snap("2025-11-20", 43.0), snap("2025-11-24", 46.0)))
        assertEquals(6.0, m.delta!!, 1e-9)
        assertEquals(Tone.Unfavourable, m.deltaTone)
        assertEquals("and rose 6 points this week.", m.changeClause)
        assertEquals(MacroStressCopy.VS_WEEK_AGO, m.deltaReference)
        assertEquals(Fmt.pts(6.0), m.deltaText)
        assertEquals("Market pressure is Normal", m.leadClause)
    }

    @Test
    fun `falling stress is Favourable and a flat week is Neutral`() {
        val fall = build(listOf(snap("2025-11-17", 72.0), snap("2025-11-24", 61.0)))
        assertEquals(Tone.Favourable, fall.deltaTone)
        assertEquals("and fell 11 points this week.", fall.changeClause)

        val flat = build(listOf(snap("2025-11-17", 50.2), snap("2025-11-24", 50.0)))
        assertEquals(Tone.Neutral, flat.deltaTone)
        assertEquals("and stayed the same this week.", flat.changeClause)
    }

    @Test
    fun `without a reading a week back the change is against the previous reading, by date`() {
        val m = build(listOf(snap("2025-11-21", 50.0), snap("2025-11-24", 51.0)))
        assertEquals("and rose 1 point since ${MacroStressModels.nb("Fri 21 Nov")}.", m.changeClause)
        assertEquals("vs ${MacroStressModels.nb("Fri 21 Nov")}", m.deltaReference)
    }

    @Test
    fun `one reading has no change to compare`() {
        val m = build(listOf(snap("2025-11-24", 30.0)))
        assertNull(m.delta)
        assertNull(m.changeClause)
        assertEquals(Tone.Neutral, m.deltaTone)
        assertEquals(MacroStressCopy.chartTitleOne(30.0), m.chartTitle)
    }

    @Test
    fun `the x axis carries dates, oldest first, within the selected range`() {
        val history = listOf(
            snap("2025-11-24", 46.0),
            snap("2025-11-10", 38.0),
            snap("2025-11-17", 40.0),
            snap("2025-11-20", 43.0),
        )
        val month = build(history + snap("2025-10-20", 90.0), range = 30)
        assertEquals(LocalDate.of(2025, 11, 10), month.chart.dates!!.first())
        assertEquals(listOf("10 Nov", "17 Nov", "20 Nov", "24 Nov").map(MacroStressModels::nb), month.chart.xLabels)
        assertEquals(listOf(38.0, 40.0, 43.0, 46.0), month.chart.series.single().values)
        // 15 days of history in a 30-day range: the text names where the readings start and how many there are.
        assertEquals("Market pressure rose from 38 to 46 since ${MacroStressModels.nb("10 Nov")}, 4 scores", month.chartTitle)
        assertEquals("Score 0 to 100, higher is more pressure, since ${MacroStressModels.nb("10 Nov")}, 4 scores", month.chartSubtitle)
        assertTrue(month.chartSummary.contains("Since ${MacroStressModels.nb("10 Nov")}, 4 scores"))
        // History that covers the whole range keeps the range's days.
        val whole = build(listOf(snap("2025-10-27", 43.0), snap("2025-11-20", 44.0), snap("2025-11-24", 46.0)), range = 30)
        assertEquals("Market pressure rose from 43 to 46 over 30 days", whole.chartTitle)
        assertEquals(MacroStressCopy.chartSubtitle(30), whole.chartSubtitle)
    }

    @Test
    fun `changes are taken between the scores as shown, so the numbers on screen add up`() {
        // 32.82 shows as 33 and 38.40 as 38: the change reads +5, not the +6 of the raw difference (5.58).
        assertEquals(5.0, MacroStressModels.shownChange(32.82, 38.40), 0.0)
        assertEquals(1.0, MacroStressModels.shownChange(48.5, 49.5), 0.0)
        assertEquals(-1.0, MacroStressModels.shownChange(-0.4, -0.5), 0.0)
        val m = build(listOf(snap("2025-11-17", 32.82), snap("2025-11-24", 38.40)))
        assertEquals(5.0, m.delta!!, 0.0)
        assertEquals("and rose 5 points this week.", m.changeClause)
        assertEquals("Market pressure rose from 33 to 38 since ${MacroStressModels.nb("17 Nov")}, 2 scores", m.chartTitle)
        assertEquals("+5", m.table!!.rows.first().delta)
    }

    @Test
    fun `dates in the readout and the eyebrow do not break inside`() {
        val m = build(listOf(snap("2025-11-10", 38.0), snap("2025-11-24", 46.0)))
        assertEquals("10\u00A0Nov", m.windowStartText)
        assertEquals("Mon\u00A024\u00A0Nov", m.asOfText)
        assertEquals("Market pressure · as\u00A0of\u00A024\u00A0Nov", MacroStressCopy.eyebrow(MacroStressModels.nb("24 Nov")))
    }

    @Test
    fun `the readout's change names the window's first reading as its basis`() {
        val history = listOf(snap("2025-11-10", 38.0), snap("2025-11-24", 46.0))
        assertEquals(MacroStressModels.nb("10 Nov"), build(history).windowStartText)
        assertEquals("+8 points since 10 Nov", MacroStressCopy.changeSinceStart(Fmt.pts(8.0), "10 Nov"))
        // One reading: no change, so no basis.
        assertNull(build(listOf(snap("2025-11-24", 46.0))).windowStartText)
    }

    @Test
    fun `one reading per date, the later calculation wins`() {
        val readings = MacroStressModels.readings(
            null,
            listOf(
                snap("2025-11-24", 46.0, calculatedAt = "2025-11-24T15:00:00Z"),
                snap("2025-11-24", 44.0, calculatedAt = "2025-11-24T09:00:00Z"),
                snap("not a date", 10.0),
            ),
        )
        assertEquals(1, readings.size)
        assertEquals(46.0, readings.single().score, 1e-9)
    }

    @Test
    fun `an unknown range falls back to 30 days`() {
        assertEquals(30, MacroStressModels.normalizeRange(45))
        assertEquals(90, MacroStressModels.normalizeRange(90))
        assertEquals(7300, MacroStressModels.normalizeRange(7300))
    }

    private val before = snap(
        "2025-11-17",
        45.0,
        listOf(
            sub("TREASURY_DAILY_10Y", 90.0, 4.6), sub("TREASURY_DAILY_2Y", 80.0, 4.4), sub("BLS_CPI_U_ALL_ITEMS", 70.0, 3.0),
            sub("BLS_UNEMPLOYMENT_RATE", 25.0, 4.1), sub("MARKET_STRESS", 10.0, -3.0),
        ),
    )

    @Test
    fun `the headline names the part that did most of the rise since the week before`() {
        val after = before.copy(
            marketDate = "2025-11-24", score = 55.0,
            subScores = before.subScores.map { if (it.inputName == "MARKET_STRESS") it.copy(normalizedScore = 50.0, rawValue = -1.7) else it },
        )
        // A day in between says nothing: the parts change on the same basis as the header.
        val m = build(listOf(before, after.copy(marketDate = "2025-11-21"), after))
        assertEquals("Nervous markets did most of the rise", m.factorHeadline)
        val stress = m.factors.first { it.key == "STRESS" }
        assertEquals(40.0, stress.change!!, 1e-9)
        assertEquals(Tone.Unfavourable, stress.changeTone)
        assertEquals("+40 points", stress.changeText)
        assertEquals("index ${Fmt.MINUS}1.7 · normal pressure", stress.sub)
        assertTrue(stress.means!!.endsWith("It was lower in 50 of 100 weeks, 2007 to 2025."))
        assertTrue(stress.spoken.endsWith("50 of 100, normal pressure, +40 points since ${MacroStressModels.nb("Mon 17 Nov")}"))
        assertEquals(MacroStressCopy.changeSince(MacroStressModels.nb("Mon 17 Nov")), m.factorDeck)
    }

    @Test
    fun `two numbers of one part are one row with their average`() {
        val m = build(listOf(before))
        assertEquals(listOf("RATES", "PRICES", "JOBS", "STRESS"), m.factors.map { it.key })
        val rates = m.factors.first()
        assertEquals(85.0, rates.score, 0.0)
        assertEquals("10-year 4.60%, 2-year 4.40% · high pressure", rates.sub)
        assertTrue(rates.means!!.endsWith("The 10-year was lower in 90 of 100 weeks, 2007 to 2025, the 2-year in 80."))
        assertEquals("Interest rates press the most", m.factorHeadline)
    }

    @Test
    fun `with no change the headline names the heaviest part, or says pressure is even`() {
        assertEquals(
            "Prices press the most",
            build(listOf(snap("2025-11-24", 55.0, listOf(sub("BLS_CPI_U_ALL_ITEMS", 85.0), sub("MARKET_STRESS", 25.0))))).factorHeadline,
        )
        assertEquals(
            MacroStressCopy.EVEN_PRESSURE,
            build(listOf(snap("2025-11-24", 55.0, listOf(sub("BLS_CPI_U_ALL_ITEMS", 55.0), sub("MARKET_STRESS", 55.0))))).factorHeadline,
        )
        assertEquals(MacroStressCopy.NO_FACTORS, build(listOf(snap("2025-11-24", 55.0))).factorHeadline)
    }

    @Test
    fun `a number that could not be read is left out without a word`() {
        val m = build(listOf(snap("2025-11-24", 50.0, listOf(sub("BLS_CPI_U_ALL_ITEMS", 50.0), sub("MARKET_STRESS", null, available = false)), missing = listOf("BEA_REAL_GDP:stale_period"))))
        assertEquals(listOf("PRICES"), m.factors.map { it.key })
    }

    @Test
    fun `a long range draws its own scores and leaves the change of the week alone`() {
        val days = listOf(snap("2025-11-17", 40.0), snap("2025-11-24", 46.0))
        val months = listOf(snap("2007-02-23", 44.0), snap("2008-10-31", 86.0), snap("2025-10-31", 50.0), snap("2025-11-24", 46.0))
        val m = MacroStressModels.build(days.last(), days, 7300, fmt, months)!!
        assertEquals(listOf(44.0, 86.0, 50.0, 46.0), m.chart.series.single().values)
        assertEquals("Market pressure rose from 44 to 46 since ${MacroStressModels.nb("Feb 2007")}", m.chartTitle)
        assertEquals("and rose 6 points this week.", m.changeClause)
        assertTrue(m.chartSubtitle.endsWith("one score a month"))
        // Until they are here, the days there are.
        assertEquals(2, MacroStressModels.build(days.last(), days, 7300, fmt)!!.chart.dates!!.size)
    }

    @Test
    fun `the past says higher or lower, whichever is more than half`() {
        assertEquals("Higher than in 81 of 100 weeks since 2007", MacroStressCopy.pastHeadline(81, "2007"))
        assertEquals("Lower than in 90 of 100 weeks since 2007", MacroStressCopy.pastHeadline(10, "2007"))
    }

    @Test
    fun `an input reads its value and period in words`() {
        assertEquals("21 Nov", MacroStressModels.period("rates|fresh|10Y above 4.25% (2025-11-21).", fmt))
        assertEquals("Oct 2025", MacroStressModels.period("inflation|fresh|CPI rising (2025-10).", fmt))
        assertEquals("Q3 2025", MacroStressModels.period("growth|stale|GDP slowing (2025-Q3).", fmt))
        assertNull(MacroStressModels.period("no period here", fmt))
        assertEquals("4.40%", MacroStressModels.reading(sub("TREASURY_DAILY_10Y", 85.0, raw = 4.4, notes = "x (2025-11-21)."), fmt))
        assertEquals("+3.7% in a year, Oct 2025", MacroStressModels.reading(sub("BLS_CPI_U_ALL_ITEMS", 82.0, raw = 3.7, notes = "x (2025-10)."), fmt))
    }

    @Test
    fun `copy readings as table pastes plain numbers and ISO dates`() {
        val m = build(listOf(snap("2025-11-20", 46.0), snap("2025-11-24", 40.5)))
        val lines = m.tsv!!.split("\n").map { it.split("\t") }
        assertEquals(listOf(MacroStressCopy.TABLE_DATE, MacroStressCopy.TSV_SCORE, MacroStressCopy.TSV_CHANGE), lines[0])
        assertEquals(listOf("2025-11-24", "40.5", "-5.5"), lines[1])
        assertEquals(listOf("2025-11-20", "46.0", ""), lines[2])
    }

    @Test
    fun `the readings table is newest first with toned changes`() {
        val m = build(listOf(snap("2025-11-20", 40.0), snap("2025-11-24", 46.0)))
        val table = m.table!!
        assertEquals(listOf("Mon 24 Nov", "Thu 20 Nov"), table.rows.map { it.label })
        assertEquals("+6", table.rows.first().delta)
        assertEquals(Tone.Unfavourable, table.rows.first().deltaTone)
        assertNull(table.rows.last().delta)
        assertEquals(MacroStressCopy.TABLE_CHANGE, table.deltaHeader)
    }

    @Test
    fun `no readings builds nothing`() {
        assertNull(MacroStressModels.build(null, emptyList(), 30, fmt))
    }

    @Test
    fun theScoreIsWrittenOutAsASum() {
        // The real numbers of 24 December 2026.
        assertEquals(
            "98 + 82 + 75 + 33 + 20, divided by 5, is 62. Every part counts the same.",
            MacroStressCopy.sum(listOf(97.95, 82.1, 74.9, 33.1, 19.75), 61.56),
        )
        // The person's own mix is not a plain average, so no sum is claimed.
        assertNull(MacroStressCopy.sum(listOf(98.0, 82.0, 75.0, 33.0, 20.0), 55.0))
        assertNull(MacroStressCopy.sum(listOf(85.0), 85.0))
    }
}
