package com.thesis.mobile.preview.fixtures

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CompanyStoryView
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.StoryBarView
import com.thesis.mobile.model.StorySourceView
import com.thesis.mobile.ui.screens.CompanyStoriesScreen
import java.time.LocalDate

/** Weekly company stories, seen on 23 December 2026 (the clock of [TodayPageFixtures]). */
object CompanyStoryFixtures {
    private val week = LocalDate.of(2026, 12, 20)
    private val report = StorySourceView("Yearly report (10-K)", "https://www.sec.gov/ix?doc=1", LocalDate.of(2026, 10, 30))

    private fun bars(vararg rows: Triple<String, Double, String>) = rows.map { StoryBarView(it.first, it.second, it.third) }

    private val apple = CompanyStoryView(
        "AAPL:$week", week, "AAPL", "Apple", "Apple keeps 28 cents of every dollar it sells.",
        "Four years earlier it kept 25 cents. The company sells more services now, such as storage and music, and those cost less to make than phones.",
        "28¢",
        bars(Triple("2022", 25.3, "25¢"), Triple("2023", 25.3, "25¢"), Triple("2024", 24.0, "24¢"), Triple("2025", 26.9, "27¢"), Triple("2026", 28.2, "28¢")),
        report,
    )
    private val jpm = CompanyStoryView(
        "JPM:$week", week, "JPM", "JPMorgan", "Its cash went out faster than it came in.",
        "For a bank that is normal in some years: it lends more than it collects. The year before it was the other way round.",
        null, bars(Triple("2023", 13.0, "$13.0B"), Triple("2024", -42.0, "-$42.0B"), Triple("2025", 21.5, "$21.5B"), Triple("2026", -147.8, "-$147.8B")),
        report.copy(url = null),
    )
    private val microsoft = CompanyStoryView(
        "MSFT:$week", week, "MSFT", "Microsoft", "Microsoft has $478.8B of work it still has to deliver.",
        "Customers have signed for it, and Microsoft counts it as sales when it delivers. A year earlier it was $298.0B.",
        "$478.8B", null, report.copy(title = "Quarterly report (10-Q)", date = null),
    )
    private val plain = CompanyStoryView(
        "NVDA:$week", week, "NVDA", "NVIDIA", "Most of its sales come from a few customers.", "Four customers made up more than half of all sales in the last quarter.",
    )

    /** Every text as long as the server may send it. */
    val longest = CompanyStoryView(
        "PM:$week", week, "PM", "Philip Morris International",
        "Smoke-free products now bring in 42 cents of every dollar it sells, up from 13 before it.",
        ("Eight years earlier it was 13 cents. The company sells heated tobacco and nicotine pouches in more than ninety countries, and " +
            "they grow while cigarettes shrink a little every year. It borrowed sixteen billion dollars to buy Swedish Match, and still pays " +
            "that back. It hopes that two thirds of its sales will be smoke-free by 2030."),
        "$1,478.8B",
        bars(Triple("FY 2022", 1032.1, "$1,032.1B"), Triple("FY 2023", 1035.3, "$1,135.3B"), Triple("FY 2024", 1238.0, "$1,238.0B"), Triple("FY 2025", 1339.0, "$1,339.0B"), Triple("FY 2026", 1478.8, "$1,478.8B")),
        report.copy(title = "Yearly report of a foreign company (20-F)"),
    )

    val view = StoriesView(LocalDate.of(2026, 12, 27), 4, listOf(apple, jpm, microsoft, plain))
    val none = view.copy(stories = emptyList())
    val long = view.copy(stories = listOf(longest, longest.copy(id = "2", bars = null)))
    /** Four weeks of four companies. */
    val month = view.copy(
        stories = (0L..3L).flatMap { w -> view.stories.map { it.copy(id = "${it.ticker}:$w", week = week.minusWeeks(w)) } },
    )
}

@Composable
fun CompanyStoriesPreview(
    view: StoriesView? = CompanyStoryFixtures.view,
    startAt: Int? = null,
    seen: Set<String> = emptySet(),
    failed: Boolean = false,
    onSeen: (String) -> Unit = {},
    onOpenCompany: (String) -> Unit = {},
    onRefresh: () -> Unit = {},
    onClose: () -> Unit = {},
) = TodayPageLocals {
    CompanyStoriesScreen(
        view, failed, seen, TodayPageFixtures.view.companies.map { it.ticker }, PaddingValues(top = 24.dp, bottom = 16.dp), onRefresh, onSeen,
        onOpenCompany, onClose, startAt,
    )
}
