package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.model.NameDetailView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.screens.NameScreen
import org.junit.Test

/** "Before you buy" near the top of a company page without a Deep Dive. */
class BeforeYouBuyRenders {
    private fun page(name: String, view: BeforeYouBuyView?, fontScale: Float = 1f) =
        renderScreen(name, heightDp = if (fontScale > 1) 2_600 else 1_500, fontScale = fontScale, settleMs = 2_500) {
            NamesFixtures.Clocked {
                NameScreen(
                    padding = PaddingValues(top = 24.dp),
                    ticker = view?.ticker ?: "SPY",
                    detail = NameDetailView(
                        view?.ticker ?: "SPY", snapshot = null, delta = null, summary = null, notesTrail = emptyList(), alerts = emptyList(),
                        reports = emptyList(), beforeBuy = view,
                    ),
                    following = true,
                    companyName = view?.company ?: "SPDR S&P 500",
                    now = NamesFixtures.now,
                    onBack = {},
                )
            }
        }

    @Test fun allGood() { page("before-buy-all-good", NVIDIA) }
    @Test fun allGoodLarge() { page("before-buy-all-good-2x", NVIDIA, fontScale = 2f) }
    @Test fun oneOn() { page("before-buy-one-on", MICROSOFT) }
    @Test fun bank() { page("before-buy-bank", BANK) }
    @Test fun missing() {
        page(
            "before-buy-missing",
            MICROSOFT.copy(ticker = "JPM", company = "JPMorgan Chase & Company of New York and Delaware", unknown = 2, questions = MICROSOFT.questions.take(2)),
        )
    }
    @Test fun noQuestions() { page("before-buy-no-questions", NVIDIA.copy(ticker = "NFLX", company = "Netflix", customerPercent = null, questions = emptyList())) }
    @Test fun nothing() { page("before-buy-nothing", null) }

    companion object {
        /** Nvidia's year to January 2026 and Microsoft's to June 2026, as the server answers them. */
        val NVIDIA = BeforeYouBuyView(
            "NVDA", "Nvidia", 2026, "2026-01-25", 0, 0, 22, 12,
            listOf(DeepDiveQuestion.StrongestArgument, DeepDiveQuestion.GoodsAndBills, DeepDiveQuestion.LargestCustomer),
        )
        val MICROSOFT = BeforeYouBuyView(
            "MSFT", "Microsoft", 2026, "2026-06-30", 1, 0, null, null,
            listOf(DeepDiveQuestion.StrongestArgument, DeepDiveQuestion.WhichLight, DeepDiveQuestion.GoodsAndBills),
        )
        /** A bank: its test on cash is not used, so its lamp stays dark (finding 07). */
        val BANK = BeforeYouBuyView("JPM", "JPMorgan Chase", 2025, "2025-12-31", 0, 1, null, null, emptyList(), kind = "bank")
    }
}
