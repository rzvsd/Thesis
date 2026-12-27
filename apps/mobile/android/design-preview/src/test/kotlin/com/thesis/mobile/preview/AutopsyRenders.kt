package com.thesis.mobile.preview

import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.preview.fixtures.AutopsyFixtures
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.screens.AutopsyFormMode
import com.thesis.mobile.ui.screens.AutopsyScreen
import java.time.LocalDate
import org.junit.Test

/** "What happened since I bought?". Run: render.sh '^autopsy-' */
class AutopsyRenders {
    private fun page(
        name: String,
        page: AutopsyPage?,
        ticker: String = page?.ticker ?: "NKE",
        fontScale: Float = 1f,
        widthDp: Int = PhoneSpec.WIDTH_DP,
        heightDp: Int = PhoneSpec.HEIGHT_DP,
        form: AutopsyFormMode = AutopsyFormMode.Closed,
    ) = renderScreen(name, widthDp = widthDp, heightDp = heightDp, fontScale = fontScale, settleMs = 2_500) {
        NamesFixtures.Clocked {
            AutopsyScreen(
                ticker, page, onSave = { _, _ -> null }, onDelete = { null }, onDay = {}, onRetry = {}, onBack = {},
                companyName = "Nike", today = AutopsyFixtures.today, startForm = form,
            )
        }
    }

    private val nike get() = AutopsyFixtures.page(AutopsyFixtures.nike)

    @Test fun top() { page("autopsy-nike", nike) }
    @Test fun whole() { page("autopsy-nike-full", nike, heightDp = 3_700) }
    @Test fun wholeLarge() { page("autopsy-nike-2x", nike, fontScale = 2f, heightDp = 7_600) }
    @Test fun narrow() { page("autopsy-nike-narrow", nike, widthDp = PhoneSpec.NARROW_WIDTH_DP) }
    /** The dearest price that can be typed, in the largest letters on a narrow phone: the label may not break the page. */
    @Test fun dearest() {
        val view = AutopsyFixtures.nike
        val price = view.autopsy!!.price!!
        val dear = price.copy(from = price.from.copy(price = 10_000_000.0, typed = true), to = price.to.copy(price = 9_999_999.99))
        page("autopsy-dearest", AutopsyFixtures.page(view.copy(autopsy = view.autopsy!!.copy(price = dear))), fontScale = 2f, widthDp = PhoneSpec.NARROW_WIDTH_DP)
    }
    @Test fun tag() { page("autopsy-unitedhealth-full", AutopsyFixtures.page(AutopsyFixtures.unitedHealth), heightDp = 3_300) }
    @Test fun sales() { page("autopsy-intel-full", AutopsyFixtures.page(AutopsyFixtures.intel), heightDp = 3_600) }
    @Test fun writing() { page("autopsy-writing", AutopsyFixtures.page(AutopsyFixtures.unitedHealth, isWriting = true), heightDp = 1_300) }
    @Test fun form() { page("autopsy-form", AutopsyFixtures.page(AutopsyFixtures.empty)) }
    @Test fun formLarge() { page("autopsy-form-2x", AutopsyFixtures.page(AutopsyFixtures.empty), fontScale = 2f, heightDp = 1_900) }
    @Test fun edit() { page("autopsy-edit", nike, form = AutopsyFormMode.Change, heightDp = 1_100) }

    /** Bought three times: a page for each day. */
    private val often get() = AutopsyFixtures.nike.copy(days = listOf("2024-06-14", "2025-01-02", "2025-08-20").map(LocalDate::parse))
    @Test fun severalDays() { page("autopsy-days", AutopsyFixtures.page(often)) }
    @Test fun severalDaysLarge() { page("autopsy-days-2x", AutopsyFixtures.page(often), fontScale = 2f, widthDp = PhoneSpec.NARROW_WIDTH_DP) }
    @Test fun otherDay() {
        page("autopsy-days-loading", AutopsyPage("NKE", often, CompanyLoad.Loading, day = often.days.last()))
    }
    @Test fun otherDayFailed() {
        page("autopsy-days-failed", AutopsyPage("NKE", often, CompanyLoad.Failed, AppMessages.NO_CONNECTION, day = often.days.last()))
    }
    @Test fun addOne() { page("autopsy-add", AutopsyFixtures.page(often), form = AutopsyFormMode.Add) }
    @Test fun loading() { page("autopsy-loading", null) }
    @Test fun failed() { page("autopsy-failed", AutopsyPage("NKE", load = CompanyLoad.Failed, error = AppMessages.NO_CONNECTION)) }
    @Test fun secDown() {
        page("autopsy-sec-down", AutopsyFixtures.page(AutopsyFixtures.nike.copy(autopsy = null, story = null, secUnavailable = true)))
    }
}
