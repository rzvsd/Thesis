package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** The person's own mix of Macro Stress: the server's average, with weights. */
class MacroWeightsTest {
    private fun sub(id: String, score: Double?) = SentimentSubScoreView(
        inputName = id, provider = "official_macro", available = score != null, weight = 1.0, normalizedScore = score,
    )

    private val day = SentimentSnapshotView(
        id = "s", marketDate = "2026-12-24", score = 55.0, label = "",
        subScores = listOf(sub("TREASURY_10Y", 85.0), sub("BLS_CPI_U", 55.0), sub("EIA_WTI", 25.0), sub("BEA_REAL_GDP", null)),
        missingInputs = listOf("BEA_REAL_GDP:stale_period"), calculatedAt = "2026-12-24T12:00:00Z",
    )

    @Test
    fun withoutAChangeTheServersReadingIsShownAsItIs() {
        assertSame(day, MacroWeights.apply(day, emptyMap()))
        // Every known input at 1 is the server's own sum.
        assertEquals(day.score, MacroWeights.apply(day, mapOf("TREASURY_10Y" to 1.0))!!.score, 0.0)
    }

    @Test
    fun aWeightPullsTheScoreTowardsItsInput() {
        // (85 x 3 + 55 + 25) / 5
        assertEquals(67.0, MacroWeights.apply(day, mapOf("TREASURY_10Y" to 3.0))!!.score, 0.0)
        // (85 x 0.5 + 55 + 25) / 2.5
        assertEquals(49.0, MacroWeights.apply(day, mapOf("TREASURY_10Y" to 0.5))!!.score, 0.0)
    }

    @Test
    fun aNumberThatSharesItsPartCountsHalf() {
        val shared = day.copy(
            score = 55.0,
            subScores = listOf(sub("TREASURY_10Y", 90.0).copy(weight = 0.25), sub("TREASURY_2Y", 70.0).copy(weight = 0.25), sub("BLS_CPI_U", 30.0).copy(weight = 0.5)),
        )
        assertEquals(55.0, MacroWeights.apply(shared, mapOf("BLS_CPI_U" to 1.0))!!.score, 0.0)
        assertEquals(listOf(25.0, 25.0, 50.0), MacroWeights.rows(shared, emptyMap()).map { it.share })
    }

    @Test
    fun anInputAtZeroIsLeftOutOfTheScoreAndOfThePage() {
        val own = MacroWeights.apply(day, mapOf("EIA_WTI" to 0.0, "BEA_REAL_GDP" to 0.0))!!
        assertEquals(70.0, own.score, 0.0)
        assertEquals(listOf("TREASURY_10Y", "BLS_CPI_U"), own.subScores.map { it.inputName })
        assertTrue(own.missingInputs.isEmpty())
    }

    @Test
    fun aDayWithoutAnyInputThatCountsHasNoScore() {
        assertNull(MacroWeights.apply(day, mapOf("TREASURY_10Y" to 0.0, "BLS_CPI_U" to 0.0, "EIA_WTI" to 0.0)))
        assertNull("an old day that kept no inputs", MacroWeights.apply(day.copy(subScores = emptyList()), mapOf("EIA_WTI" to 2.0)))
    }

    @Test
    fun theSheetSharesTheScoreAndKeepsOneInputOn() {
        val rows = MacroWeights.rows(day, mapOf("TREASURY_10Y" to 2.0))
        assertEquals(listOf(50.0, 25.0, 25.0), rows.map { it.share })
        assertFalse(MacroWeights.isLast(rows[0], rows))
        val one = MacroWeights.rows(day, mapOf("TREASURY_10Y" to 0.0, "BLS_CPI_U" to 0.0))
        assertEquals(100.0, one[2].share, 0.0)
        assertTrue(MacroWeights.isLast(one[2], one))
        assertFalse("an input that is off can be turned on", MacroWeights.isLast(one[0], one))
    }
}
