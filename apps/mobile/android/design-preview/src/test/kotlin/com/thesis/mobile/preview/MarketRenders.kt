package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CompanyInsidersView
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.InsiderGroupView
import com.thesis.mobile.model.MonthPriceView
import com.thesis.mobile.model.PriceAgainstProfit
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.screens.NameScreen
import java.time.LocalDate
import kotlin.math.sin
import org.junit.Test

/** "Share price" and "Boss trades" on the company page (made-up figures). Run: render.sh '^market-' */
class MarketRenders {
    private fun prices(months: Int) = CompanyPricesView(
        "AAPL",
        (0 until months).map { i ->
            MonthPriceView(LocalDate.of(2026, 11, 27).minusMonths((months - 1 - i).toLong()), 40 + i * 2.4 + 18 * sin(i / 4.0))
        },
        profitNow = PriceAgainstProfit.Times(39.9, 358.54, 8.98),
        profitFiveYearsAgo = PriceAgainstProfit.Times(28.6, 160.24, 5.61).takeIf { months > 60 },
    )

    private val insiders = CompanyInsidersView(
        "AAPL", true, 1, 5,
        listOf(
            InsiderGroupView("Finance chief (CFO)", true, 1, 2_000.0, 310_000.0, 0, "2026-11-16", "https://www.sec.gov/x"),
            InsiderGroupView("Board member", false, 3, 390_000.0, 118_506_376.0, 0, "2026-11-16", "https://www.sec.gov/x"),
            InsiderGroupView("Chief executive (CEO)", false, 2, 90_361.0, null, 2, "2026-10-02", "https://www.sec.gov/x"),
        ),
        secUnavailable = false,
    )

    private fun page(name: String, prices: CompanyPricesView?, insiders: CompanyInsidersView?, fontScale: Float = 1f) =
        renderScreen(name, heightDp = if (fontScale > 1) 9_000 else 6_000, fontScale = fontScale, settleMs = 2_000) {
            NamesFixtures.Clocked {
                NameScreen(
                    padding = PaddingValues(top = 24.dp),
                    ticker = "AAPL",
                    detail = NamesFixtures.detail.copy(prices = prices, insiders = insiders),
                    following = true,
                    companyName = "Apple Inc.",
                    now = NamesFixtures.now,
                    onBack = {},
                )
            }
        }

    @Test fun full() { page("market-full", prices(121), insiders) }
    @Test fun fullLarge() { page("market-full-2x", prices(121), insiders, fontScale = 2f) }
    @Test fun young() {
        page("market-young", prices(30).copy(profitNow = PriceAgainstProfit.Loss), insiders.copy(reading = true))
    }
}
