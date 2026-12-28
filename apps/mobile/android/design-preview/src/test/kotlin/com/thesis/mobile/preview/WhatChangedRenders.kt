package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.ChangeTone
import com.thesis.mobile.model.CompanyChange
import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.preview.fixtures.TodayPagePreview
import com.thesis.mobile.ui.copy.WhatChangedCopy
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.today.NewerReport
import org.junit.Test

/** "What changed" near the top of a company page whose newest report is newer than the person's last Deep Dive. */
class WhatChangedRenders {
    private fun page(name: String, view: WhatChangedView, fontScale: Float = 1f) =
        renderScreen(name, heightDp = if (fontScale > 1) 2_200 else 1_100, fontScale = fontScale, settleMs = 2_500) {
            NamesFixtures.Clocked {
                NameScreen(
                    padding = PaddingValues(top = 24.dp),
                    ticker = view.ticker,
                    detail = NamesFixtures.detail.copy(ticker = view.ticker, whatChanged = view),
                    following = true,
                    companyName = view.company,
                    now = NamesFixtures.now,
                    onBack = {},
                )
            }
        }

    @Test fun priced() { page("what-changed-priced", APPLE) }
    @Test fun pricedLarge() { page("what-changed-priced-2x", APPLE, fontScale = 2f) }
    @Test fun free() { page("what-changed-free", APPLE.copy(product = null, price = null, beforePaid = false)) }
    @Test fun nothing() { page("what-changed-nothing", APPLE.copy(changes = emptyList())) }
    @Test fun unknown() {
        page("what-changed-unknown", APPLE.copy(company = "JPMorgan Chase & Company of New York and Delaware", changes = null, isAvailable = false))
    }
    @Test fun theirs() {
        page(
            "what-changed-theirs",
            APPLE.copy(
                afterReportId = "r-2", product = null, price = null,
                changes = listOf(
                    CompanyChange(ChangeTone.Better, "Cash generation improved.", "Free cash flow in twelve months: $108B, $96B before."),
                    CompanyChange(ChangeTone.Worse, "Sales growth slowed for the second quarter in a row.", "Sales grew 5% against the same quarter a year earlier. At the earlier report they grew 8%."),
                    CompanyChange(ChangeTone.Warning, "A new warning sign appeared.", "Debt: it owes 3.4 times what it earns in a year."),
                ),
            ),
        )
    }

    private val newer = listOf(
        NewerReport("AAPL", WhatChangedCopy.isOut("Apple", "2026-Q3"), WhatChangedCopy.headline(3)),
        NewerReport("MSFT", WhatChangedCopy.isOut("Microsoft", "2026-Q3"), WhatChangedCopy.headline(1)),
    )
    @Test fun today() { renderScreen("what-changed-today") { TodayPagePreview(newerReports = newer.take(1)) } }
    @Test fun todayLarge() { renderScreen("what-changed-today-2x", heightDp = 1_800, fontScale = 2f) { TodayPagePreview(newerReports = newer) } }

    companion object {
        /** The owner's own example. */
        val APPLE = WhatChangedView(
            "AAPL", "Apple", "2026-Q2", "r-1", "2026-09-14T09:12:00Z", true, "2026-Q3", "2026-11-02", null,
            listOf(
                CompanyChange(ChangeTone.Better, "Cash generation improved."),
                CompanyChange(ChangeTone.Worse, "Sales growth slowed for the second quarter in a row."),
                CompanyChange(ChangeTone.Warning, "A new warning sign appeared."),
            ),
            DeepDiveProduct.QuarterUpdate, true, "€4.99",
        )
    }
}
