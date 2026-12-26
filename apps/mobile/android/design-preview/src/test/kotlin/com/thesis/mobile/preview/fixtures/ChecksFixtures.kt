package com.thesis.mobile.preview.fixtures

import com.thesis.mobile.model.CheckBasis
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckReading
import com.thesis.mobile.model.CheckStatus
import com.thesis.mobile.model.CompanyCheckView
import com.thesis.mobile.model.CompanyChecksView

/** A person's checks on one company. Made-up figures for renders and tests only. */
object ChecksFixtures {
    private fun quarter(value: Double) = CheckReading(value, "2026-09-30", CheckBasis.Quarter)
    private val cash = CheckReading(67_000.0, "2026-09-30", CheckBasis.TwelveMonths)

    val none = CompanyChecksView(
        ticker = "AAPL",
        checks = emptyList(),
        readings = mapOf(
            CheckMetric.SalesGrowth to quarter(18.4),
            CheckMetric.ProfitGrowth to null,
            CheckMetric.GrossMargin to quarter(69.1),
            CheckMetric.OperatingMargin to quarter(49.8),
            CheckMetric.NetMargin to quarter(36.2),
            CheckMetric.FreeCashFlow to cash,
        ),
        currency = "USD",
        maxChecks = 5,
        alerts = true,
    )

    val margin = CompanyCheckView("c1", CheckMetric.OperatingMargin, CheckDirection.Above, 40.0, CheckStatus.Holds, quarter(49.8), quarter(46.3).copy(periodEnd = "2026-06-30"))
    val cashLine = CompanyCheckView("c2", CheckMetric.FreeCashFlow, CheckDirection.Above, 70_000.0, CheckStatus.Broken, cash, cash.copy(value = 71_600.0, periodEnd = "2026-06-30"))
    val profit = CompanyCheckView("c3", CheckMetric.ProfitGrowth, CheckDirection.Above, 5.0, CheckStatus.NotReported, null)

    /** Close to its line, and already on the wrong side a quarter earlier. */
    val cashNear = cashLine.copy(limit = 67_000.0, reading = cash.copy(value = 66_987.0), previous = cash.copy(value = 66_400.0, periodEnd = "2026-06-30"))

    /** One of every state. */
    val three = none.copy(checks = listOf(margin, cashLine, profit))
}
