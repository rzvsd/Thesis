package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.CompanyScore
import com.thesis.mobile.model.EightCheckView
import com.thesis.mobile.model.EightChecksView
import com.thesis.mobile.model.HoldingView
import java.time.LocalDate
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanyScoreModelTest {

    private fun answers(vararg checks: EightCheckView): List<String> =
        scoreSource(CompanyScore.Known(EightChecksView(1, checks.size, 2026, "USD", checks.toList()))).inputs.map { it.second }

    @Test
    fun `every question says yes or no with its numbers`() {
        assertEquals(
            listOf(
                "Yes: ${'$'}416B, was ${'$'}391B",
                "No: a little less cash than the ${'$'}112B of profit",
                "Yes: 27.5% of what it owns, was 29.3%",
                "Not reported",
            ),
            answers(
                EightCheckView("sales_up", true, "money", 416.2e9, 391.0e9),
                EightCheckView("cash_backs_profit", false, "money", 111.5e9, 112.0e9),
                EightCheckView("debt_down", true, "percent", 27.5, 29.3),
                EightCheckView("margin_up", null, "percent", null, null),
            ),
        )
    }

    @Test
    fun `a question that is not asked of a bank says so`() {
        val checks = listOf(
            EightCheckView("profit", true, "money", 5.0e9, null),
            EightCheckView("debt_down", null, "percent", null, null, asked = false),
        )
        val source = scoreSource(CompanyScore.Known(EightChecksView(1, 1, 2025, "USD", checks, kind = "bank")))
        assertEquals("Not asked of a bank", source.inputs[1].second)
        assertTrue(source.definition.orEmpty(), source.definition.orEmpty().contains("Money is what a bank works with"))
        val ordinary = scoreSource(CompanyScore.Known(EightChecksView(1, 1, 2025, "USD", checks.take(1))))
        assertTrue(ordinary.definition.orEmpty(), !ordinary.definition.orEmpty().contains("not asked"))
    }

    @Test
    fun `two numbers that read the same say which one is larger`() {
        val (up, same) = answers(
            EightCheckView("sales_up", true, "money", 8.2441e9, 8.2440e9),
            EightCheckView("sales_up", false, "money", 8.2e9, 8.2e9),
        )
        assertTrue(up, up.startsWith("Yes: a little more than the"))
        assertTrue(same, same.endsWith("in both years"))
    }

    @Test
    fun `a question this app does not know yet is left out`() {
        assertTrue(answers(EightCheckView("new_question", true, "money", 1.0, null)).isEmpty())
    }

    @Test
    fun `the exported list has the columns the import reads`() {
        val names = mapOf("AAPL" to "Apple Inc.", "BRK.B" to "Berkshire, \"B\"")
        val holdings = listOf(HoldingView("AAPL", 10.5, 1500.0))
        assertEquals(
            "\uFEFFticker,company,shares,cost_basis\r\nAAPL,Apple Inc.,10.5,1500\r\nBRK.B,\"Berkshire, \"\"B\"\"\",,\r\n",
            CompanyListCsv.build(listOf("BRK.B", "aapl"), names, holdings, Locale.US),
        )
        assertEquals(
            "\uFEFFticker;company;shares;cost_basis\r\nAAPL;Apple Inc.;10,5;1500\r\n",
            CompanyListCsv.build(listOf("AAPL"), names, holdings, Locale("ro", "RO")),
        )
        assertEquals(
            "\uFEFFticker;company;shares;cost_basis\r\nAAPL;;1,2340;1000\r\n",
            CompanyListCsv.build(listOf("AAPL"), emptyMap(), listOf(HoldingView("AAPL", 1.234, 1000.0)), Locale("ro", "RO")),
        )
        assertEquals("thesis-companies-2026-12-28.csv", CompanyListCsv.fileName(LocalDate.parse("2026-12-28")))
    }
}
