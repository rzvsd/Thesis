package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CheckBasis
import com.thesis.mobile.model.CheckDirection.Above
import com.thesis.mobile.model.CheckDirection.Below
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckMetric.FreeCashFlow
import com.thesis.mobile.model.CheckMetric.OperatingMargin
import com.thesis.mobile.model.CheckStatus
import com.thesis.mobile.ui.copy.ChecksCopy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CheckLimitsTest {

    @Test
    fun theSuggestionIsARoundNumberOnTheSafeSide() {
        assertEquals(45.0, CheckLimits.suggest(49.8, Above, OperatingMargin), 0.0)
        assertEquals(55.0, CheckLimits.suggest(49.8, Below, OperatingMargin), 0.0)
        assertEquals(14.0, CheckLimits.suggest(15.3, Above, OperatingMargin), 0.0)
        assertEquals(60_000.0, CheckLimits.suggest(67_000.0, Above, FreeCashFlow), 0.0)
        for (metric in listOf(OperatingMargin, FreeCashFlow)) {
            for (value in listOf(-999.0, -87.0, -3.2, -0.4, 0.0, 0.1, 2.3, 9.9, 10.0, 99.9, 130.0, 999.0)) {
                for (direction in listOf(Above, Below)) {
                    val line = CheckLimits.suggest(value, direction, metric)
                    assertTrue("$metric $value $direction $line", CheckLimits.holds(value, direction, line) && CheckLimits.inRange(line, metric))
                }
            }
        }
    }

    @Test
    fun aLineCanBeTypedWithACommaAPointOrAMinus() {
        assertEquals(12.5, CheckLimits.read("12,5", OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals(12.5, CheckLimits.read(" 12.5% ".trim(), OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals(-3.0, CheckLimits.read("-3", OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals(-3.0, CheckLimits.read("−3", OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals(60_250.0, CheckLimits.read("60,25", FreeCashFlow, CheckUnit.Billions)!!, 0.0)
        assertNull(CheckLimits.read("forty", OperatingMargin, CheckUnit.Percent))
        assertNull(CheckLimits.read("", OperatingMargin, CheckUnit.Percent))
        assertFalse(CheckLimits.inRange(1_001.0, OperatingMargin))
        assertTrue(CheckLimits.inRange(-10_000_000.0, FreeCashFlow))
    }

    @Test
    fun moneyIsTypedInBillionsOnlyWhenThereAreBillions() {
        assertEquals(CheckUnit.Billions, CheckLimits.unit(FreeCashFlow, 67_000.0, null))
        assertEquals(CheckUnit.Millions, CheckLimits.unit(FreeCashFlow, -83.0, null))
        assertEquals(CheckUnit.Percent, CheckLimits.unit(OperatingMargin, 5_000.0))
        assertEquals("60", CheckLimits.show(60_000.0, CheckUnit.Billions))
        assertEquals("", CheckLimits.show(null, CheckUnit.Billions))
    }

    @Test
    fun theMinusKeyTurnsTheNumberRound() {
        assertEquals("-3", CheckLimits.flip("3"))
        assertEquals("3", CheckLimits.flip("−3"))
    }

    @Test
    fun exactlyOnTheLineHolds() {
        assertTrue(CheckLimits.holds(40.0, Above, 40.0))
        assertTrue(CheckLimits.holds(40.0, Below, 40.0))
        assertFalse(CheckLimits.holds(39.9, Above, 40.0))
    }

    @Test
    fun aCheckReadsAsASentence() {
        assertEquals("Operating margin above 40%", ChecksCopy.line(OperatingMargin, Above, 40.0, "USD"))
        assertEquals("Sales growth below −2.5%", ChecksCopy.line(CheckMetric.SalesGrowth, Below, -2.5, "USD"))
        assertEquals("Free cash flow above $60.25 billion", ChecksCopy.line(FreeCashFlow, Above, 60_250.0, "USD"))
        assertEquals("Free cash flow above −€83 million", ChecksCopy.line(FreeCashFlow, Above, -83.0, "EUR"))
        assertEquals("$67.0 billion", ChecksCopy.value(FreeCashFlow, 67_000.0, "USD"))
        assertEquals("49.8% in the quarter to 30 Sep 2026", ChecksCopy.reading("49.8%", CheckBasis.Quarter, "30 Sep 2026"))
    }

    @Test
    fun moneyWithThreeDigitsAfterOneMarkIsAskedBack() {
        for (typed in listOf("1.500", "1,500", "-1.500", "−1,500", " 1.500 ")) {
            assertNull(typed, CheckLimits.read(typed, FreeCashFlow, CheckUnit.Billions))
        }
        assertEquals("1500" to "1.5", CheckLimits.unclear("1.500", FreeCashFlow))
        assertEquals("1250" to "1.25", CheckLimits.unclear("1,250", FreeCashFlow))
        assertEquals("Write 1500 or 1.5.", ChecksCopy.unclear("1500", "1.5"))
        // Both ways to write it are taken then, also when all three digits count.
        for (typed in listOf("1.500", "1,234", "100.000", "-2.050")) {
            val (whole, decimal) = CheckLimits.unclear(typed, FreeCashFlow)!!
            for (clear in listOf(whole, decimal)) {
                assertNull(clear, CheckLimits.unclear(clear, FreeCashFlow))
                assertTrue(clear, CheckLimits.read(clear, FreeCashFlow, CheckUnit.Billions) != null)
            }
        }
        for (clear in listOf("1.5", "1,25", "0.500", "1500", "1,234.50", "1.234.567", "1234.500")) assertNull(clear, CheckLimits.unclear(clear, FreeCashFlow))
        // A percent has no thousands.
        assertNull(CheckLimits.unclear("1,250", OperatingMargin))
        assertEquals(1.25, CheckLimits.read("1,250", OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals(12.35, CheckLimits.read("12.345%", OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertTrue(CheckLimits.isUntouched("-60.125", "60.125"))
        // Half a million is not rounded away.
        assertEquals(12.5, CheckLimits.read("12.5", FreeCashFlow, CheckUnit.Millions)!!, 0.0)
        assertEquals(1_234.568, CheckLimits.read("1.2345678", FreeCashFlow, CheckUnit.Billions)!!, 0.0)
    }

    @Test
    fun aRoundedValueNeverReadsAsTheLineItIsNotOn() {
        assertEquals("$66.987 billion", ChecksCopy.value(FreeCashFlow, 66_987.0, "USD", limit = 67_000.0))
        assertEquals("$67.04 billion", ChecksCopy.value(FreeCashFlow, 67_040.0, "USD", limit = 67_020.0))
        assertEquals("−$1.234 billion", ChecksCopy.value(FreeCashFlow, -1_234.0, "USD", limit = -1_230.0))
        // On a line with more digits than the short form: the same words as the line.
        assertEquals("$66.987 billion", ChecksCopy.value(FreeCashFlow, 66_987.0, "USD", limit = 66_987.0))
        // On the line, or far enough from it: short.
        assertEquals("$67.0 billion", ChecksCopy.value(FreeCashFlow, 67_000.0, "USD", limit = 67_000.0))
        assertEquals("$67.0 billion", ChecksCopy.value(FreeCashFlow, 66_987.0, "USD", limit = 70_000.0))
    }

    @Test
    fun moreThanAThousandBillionIsSaidInTrillion() {
        assertEquals("Free cash flow above $1.5 trillion", ChecksCopy.line(FreeCashFlow, Above, 1_500_000.0, "USD"))
        assertEquals("Free cash flow above JPY 1 trillion", ChecksCopy.line(FreeCashFlow, Above, 1_000_000.0, "JPY"))
        assertEquals("$1.234567 trillion", ChecksCopy.limit(FreeCashFlow, 1_234_567.0, "USD"))
        assertEquals("$999.999 billion", ChecksCopy.limit(FreeCashFlow, 999_999.0, "USD"))
        assertTrue(CheckLimits.inRange(10_000_000_000.0, FreeCashFlow))
        assertFalse(CheckLimits.inRange(10_000_000_001.0, FreeCashFlow))
    }

    @Test
    fun noLongerHoldsOnlyWhenItDid() {
        assertEquals("No longer holds", ChecksCopy.status(CheckStatus.Broken, newlyBroken = true))
        assertEquals("Does not hold", ChecksCopy.status(CheckStatus.Broken, newlyBroken = false))
        assertEquals("Your check does not hold", ChecksCopy.headline(holds = 0, broken = 1, total = 1, newlyBroken = false))
        assertEquals("46.3% the quarter before", ChecksCopy.before("46.3%", CheckBasis.Quarter))
    }

    @Test
    fun theHeadlineKeepsWhatHasNoNumberApart() {
        assertEquals("1 of your 3 checks does not hold, 2 have no number yet", ChecksCopy.headline(holds = 0, broken = 1, total = 3))
        assertEquals("2 of your 3 checks do not hold, 1 has no number yet", ChecksCopy.headline(holds = 0, broken = 2, total = 3))
        assertEquals("None of your 3 checks holds", ChecksCopy.headline(holds = 0, broken = 3, total = 3))
    }

    @Test
    fun theExplanationNamesTheTimeOfItsNumber() {
        assertEquals("How much more it sold in the quarter than a year earlier.", ChecksCopy.explain(CheckMetric.SalesGrowth, CheckBasis.Quarter))
        assertEquals("How much more it sold in the year than the year before.", ChecksCopy.explain(CheckMetric.SalesGrowth, CheckBasis.Year))
        assertEquals("How much more it sold than a year earlier.", ChecksCopy.explain(CheckMetric.SalesGrowth, null))
        assertEquals("Profit margin", ChecksCopy.metric(CheckMetric.NetMargin))
    }

    @Test
    fun theHeadlineCountsWhatHolds() {
        assertEquals("2 of your 3 checks hold", ChecksCopy.headline(holds = 2, broken = 1, total = 3))
        assertEquals("1 of your 3 checks holds", ChecksCopy.headline(holds = 1, broken = 1, total = 3))
        assertEquals("Both of your checks hold", ChecksCopy.headline(holds = 2, broken = 0, total = 2))
        assertEquals("All 3 of your checks hold", ChecksCopy.headline(holds = 3, broken = 0, total = 3))
        assertEquals("Your check no longer holds", ChecksCopy.headline(holds = 0, broken = 1, total = 1))
        // Nothing reported is not the same as nothing holding.
        assertEquals("Your checks have no numbers yet", ChecksCopy.headline(holds = 0, broken = 0, total = 2))
    }

    @Test
    fun digitsOfOtherScriptsMeanTheSame() {
        assertEquals(40.0, CheckLimits.read("٤٠", CheckMetric.OperatingMargin, CheckUnit.Percent)!!, 0.0)
        assertEquals("1500" to "1.5", CheckLimits.unclear("١٫٥٠٠", CheckMetric.FreeCashFlow))
    }
}
