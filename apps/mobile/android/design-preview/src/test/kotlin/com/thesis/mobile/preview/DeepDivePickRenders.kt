package com.thesis.mobile.preview

import com.thesis.mobile.model.PeriodChoice
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.preview.fixtures.ShellFixtures
import com.thesis.mobile.ui.UiState
import com.thesis.mobile.ui.navigation.Destination
import com.thesis.mobile.ui.navigation.ShellTab
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferStep
import com.thesis.mobile.ui.shell.PeriodsProblem
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.shell.ShellActions
import com.thesis.mobile.ui.shell.ThesisShell
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Which Deep Dive?" in the shell. Run: gradle -p design-preview test -PrendersOnly -Pscreens.only='^pick-' */
class DeepDivePickRenders {

    private fun render(
        name: String,
        state: UiState,
        push: Destination = Destination.DeepDivePick("AAPL"),
        widthDp: Int = PhoneSpec.WIDTH_DP,
        fontScale: Float = 1f,
    ) = renderScreen(name, widthDp = widthDp, fontScale = fontScale) {
        ThesisShell(state = state, navigator = ShellFixtures.navigator(ShellTab.Research, push, null), actions = object : ShellActions {})
    }.forEach { assertTrue(it.name, it.length() > 0) }

    private fun pick(periods: PeriodsState?) = ShellFixtures.state.copy(deepDivePeriods = periods, reportHistory = emptyList())

    @Test fun quarters() = render("pick-quarters", pick(APPLE))
    @Test fun years() = render("pick-years", pick(PeriodsState("AAPL", APPLE.choices!!.copy(newest = "2025-FY"))))

    @Test
    fun owned() = render(
        "pick-owned",
        pick(PeriodsState("AAPL", APPLE.choices!!.copy(newest = "2025-FY"))).copy(
            reportHistory = listOf(ReportHistoryItem("r1", "j1", "deep_dive", "AAPL", "2026-11-02T10:00:00Z", "2025-FY")),
            isDeepDiveRunning = true, deepDiveBuildTicker = "AAPL", deepDiveBuildPeriod = "2024-FY",
        ),
    )

    @Test fun offline() = render("pick-offline", pick(PeriodsState("AAPL", problem = PeriodsProblem.Offline)))
    @Test fun sec() = render("pick-sec", pick(PeriodsState("AAPL", problem = PeriodsProblem.SecUnavailable)))
    @Test fun unknown() = render("pick-unknown", pick(PeriodsState("AAPL", problem = PeriodsProblem.UnknownCompany)))
    @Test fun loading() = render("pick-loading", pick(PeriodsState("AAPL")))

    @Test
    fun yearsOnly() = render("pick-years-only", pick(PeriodsState("AAPL", APPLE.choices!!.copy(newest = "2025-FY", quarters = emptyList()))))

    @Test
    fun empty() = render("pick-empty", pick(PeriodsState("AAPL", PeriodChoices("AAPL", "Apple Inc.", null, emptyList(), emptyList()))))

    @Test
    fun largeText() = render("pick-2x", pick(APPLE), widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f)

    /** The two screens after it name the period too. */
    @Test
    fun running() = render(
        "pick-then-running",
        ShellFixtures.state.copy(
            isDeepDiveRunning = true, deepDiveBuildTicker = "AAPL", deepDiveBuildPeriod = "2026-Q2", jobStatus = "running",
        ),
        push = Destination.DeepDiveRunning("AAPL", "2026-Q2"),
    )

    @Test
    fun offer() = render(
        "pick-then-offer",
        ShellFixtures.state.copy(
            deepDiveOffer = DeepDiveOffer("MSFT", OfferStep.ForSale, DeepDiveOfferTest.PRICE, period = "2025-FY"),
            deepDiveOfferPreview = DeepDiveOfferTest.MICROSOFT.copy(period = "2025-FY", fiscalYear = 2025),
        ),
        push = Destination.DeepDiveRunning("MSFT", "2025-FY"),
    )

    companion object {
        val APPLE = PeriodsState(
            "AAPL",
            PeriodChoices(
                ticker = "AAPL", company = "Apple Inc.", newest = "2026-Q3",
                years = (2025 downTo 2020).map {
                    PeriodChoice("$it-FY", if (it == 2020) null else "${it - 1}-09-28", "$it-09-27", "$it-10-31")
                },
                quarters = listOf(
                    PeriodChoice("2026-Q3", "2026-03-29", "2026-06-27"), PeriodChoice("2026-Q2", "2025-12-28", "2026-03-28"),
                    PeriodChoice("2026-Q1", "2025-09-28", "2025-12-27"), PeriodChoice("2025-Q4", "2025-06-29", "2025-09-27"),
                    PeriodChoice("2025-Q3", "2025-03-30", "2025-06-28"), PeriodChoice("2025-Q2", "2024-12-29", "2025-03-29"),
                    PeriodChoice("2025-Q1", "2024-09-29", "2024-12-28"), PeriodChoice("2024-Q4", "2024-06-30", "2024-09-28"),
                ),
            ),
        )
    }
}
