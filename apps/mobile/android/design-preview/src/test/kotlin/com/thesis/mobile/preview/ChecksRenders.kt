package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.preview.fixtures.ChecksFixtures
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.copy.DeepDiveOfferCopy
import com.thesis.mobile.ui.screens.ChecksSeed
import com.thesis.mobile.ui.screens.LocalNameSeed
import com.thesis.mobile.ui.screens.NameAnchor
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.screens.NameSeed
import com.thesis.mobile.ui.screens.RestorePurchaseDialog
import com.thesis.mobile.ui.shell.RestoreTry
import org.junit.Test

/** "Your checks" on the company page, and adding one. Run: render.sh '^checks-' */
class ChecksRenders {

    private fun page(
        name: String,
        checks: CompanyChecksView? = ChecksFixtures.three,
        load: CompanyLoad = CompanyLoad.Idle,
        panel: ChecksSeed? = null,
        fontScale: Float = 1f,
        widthDp: Int = PhoneSpec.WIDTH_DP,
        heightDp: Int = PhoneSpec.HEIGHT_DP,
    ) = renderScreen(name, widthDp = widthDp, heightDp = heightDp, fontScale = fontScale, settleMs = 2_000) {
        NamesFixtures.Clocked {
            CompositionLocalProvider(LocalNameSeed provides NameSeed(checks = panel)) {
                NameScreen(
                    padding = PaddingValues(top = 24.dp),
                    ticker = "AAPL",
                    detail = NamesFixtures.detail.copy(checks = checks, checksLoad = load),
                    following = true,
                    companyName = "Apple Inc.",
                    now = NamesFixtures.now,
                    scrollTo = NameAnchor.Checks.takeIf { panel == null },
                    onBack = {},
                )
            }
        }
    }

    @Test fun empty() { page("checks-empty", ChecksFixtures.none) }
    @Test fun emptyLarge() { page("checks-empty-2x", ChecksFixtures.none, fontScale = 2f) }
    @Test fun three() { page("checks-three") }
    @Test fun threeLarge() { page("checks-three-2x", fontScale = 2f, heightDp = 1_300) }
    @Test fun alertsOff() { page("checks-alerts-off", ChecksFixtures.three.copy(alerts = false)) }
    @Test fun behind() { page("checks-behind", ChecksFixtures.none.copy(checks = listOf(ChecksFixtures.cashNear, ChecksFixtures.profit), behind = true)) }
    @Test fun behindLarge() {
        page(
            "checks-behind-2x", ChecksFixtures.none.copy(checks = listOf(ChecksFixtures.cashNear, ChecksFixtures.profit), behind = true),
            fontScale = 2f, heightDp = 1_300,
        )
    }
    @Test fun older() { page("checks-older", load = CompanyLoad.Failed) }
    @Test fun failed() { page("checks-failed", checks = null, load = CompanyLoad.Failed) }

    @Test fun pick() { page("checks-add-1-pick", panel = ChecksSeed()) }
    @Test fun pickLarge() { page("checks-add-1-pick-2x", panel = ChecksSeed(), fontScale = 2f) }
    @Test fun limit() { page("checks-add-2-limit", ChecksFixtures.none, panel = ChecksSeed(metric = CheckMetric.OperatingMargin)) }
    @Test fun limitLarge() {
        page("checks-add-2-limit-2x", ChecksFixtures.none, panel = ChecksSeed(metric = CheckMetric.OperatingMargin), fontScale = 2f)
    }
    /** The room a number keyboard leaves. */
    @Test fun limitAboveKeyboard() {
        page(
            "checks-add-2-keyboard", ChecksFixtures.none,
            panel = ChecksSeed(metric = CheckMetric.OperatingMargin, typed = "60"), heightDp = 470,
        )
    }
    @Test fun limitMoney() { page("checks-add-2-money", ChecksFixtures.none, panel = ChecksSeed(metric = CheckMetric.FreeCashFlow)) }
    @Test fun limitUnclear() {
        page("checks-add-2-unclear", ChecksFixtures.none, panel = ChecksSeed(metric = CheckMetric.FreeCashFlow, typed = "1.500"))
    }
    @Test fun saveFailed() {
        page(
            "checks-add-3-failed", ChecksFixtures.none,
            panel = ChecksSeed(metric = CheckMetric.OperatingMargin, typed = "42,5", error = AppMessages.NO_CONNECTION),
        )
    }
    @Test fun change() { page("checks-change", panel = ChecksSeed(change = ChecksFixtures.cashLine)) }

    @Test fun restore() { renderScreen("checks-restore") { RestorePurchaseDialog(null, {}, {}) } }
    @Test fun restoreLarge() {
        renderScreen("checks-restore-failed-2x", fontScale = 2f) {
            RestorePurchaseDialog(RestoreTry(DeepDiveOfferCopy.restoreFailed(404, "purchase_not_found")), {}, {}, "GPA.1234-5678-9012-34567")
        }
    }
}
