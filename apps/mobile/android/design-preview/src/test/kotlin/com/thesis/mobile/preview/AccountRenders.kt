package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thesis.mobile.preview.fixtures.AccountFixtures
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.screens.DeleteAccountControl
import com.thesis.mobile.ui.screens.ONBOARDING_PAGE_COUNT
import com.thesis.mobile.ui.screens.OnboardingScreen
import com.thesis.mobile.ui.screens.RecoveryCodeSection
import com.thesis.mobile.ui.screens.ReportProblemRow
import com.thesis.mobile.ui.screens.SetupScreen
import com.thesis.mobile.ui.screens.UpdateScreen
import com.thesis.mobile.ui.shell.AppearancePrefs
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.UpDownScheme
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Account and entry renders (WP-G; DESIGN-DIRECTION 5.2 to 5.4, 5.22, 5.23): every state in dark and light, the A4
 * checks (1.3x, 2.0x, 360 dp), full-page captures of the scrolling screens and the reduced-motion first frame.
 * Run alone with `-Pscreens.only='^account'`.
 */
class AccountRenders {

    private fun render(
        name: String,
        widthDp: Int = PhoneSpec.WIDTH_DP,
        heightDp: Int = PhoneSpec.HEIGHT_DP,
        fontScale: Float = 1f,
        settleMs: Long = 1_500,
        reducedMotion: Boolean = false,
        upDown: UpDownScheme = UpDownScheme.Classic,
        content: @Composable () -> Unit,
    ) {
        val files = renderScreen(
            name,
            widthDp = widthDp,
            heightDp = heightDp,
            fontScale = fontScale,
            settleMs = settleMs,
            reducedMotion = reducedMotion,
            upDown = upDown,
        ) { AccountFixtures.WithFixedTime(content) }
        files.forEach { assertTrue("${it.name} was not written", it.isFile && it.length() > 0) }
    }

    // ---- Onboarding (5.2) -----------------------------------------------------------------------------------------

    private fun onboarding(name: String, page: Int, widthDp: Int = PhoneSpec.WIDTH_DP, fontScale: Float = 1f) =
        render("account-onboarding-$name", widthDp = widthDp, fontScale = fontScale) {
            OnboardingScreen(AccountFixtures.API, onComplete = {}, initialPage = page)
        }

    @Test fun onboardingFollow() = onboarding("1-follow", 0)
    @Test fun onboardingThesis() = onboarding("2-thesis", 1)
    @Test fun onboardingTools() = onboarding("3-tools", 2)
    @Test fun onboardingDeepDive() = onboarding("4-deep-dive", 3)

    @Test fun onboardingScale13() = onboarding("4-deep-dive-scale1.3", 3, fontScale = 1.3f)

    /** A4: every page on the narrow phone, and there at 2.0x. */
    @Test fun onboarding360() = (0 until ONBOARDING_PAGE_COUNT).forEach { onboarding("${it + 1}-360", it, widthDp = PhoneSpec.NARROW_WIDTH_DP) }
    @Test fun onboarding360Scale20() = (0 until ONBOARDING_PAGE_COUNT).forEach {
        onboarding("${it + 1}-360-scale2.0", it, widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f)
    }

    /** Mid-cascade (120 ms in): the fragment is further along than the title, the lede has not started. */
    @Test fun onboardingCascade() = render("account-onboarding-1-cascade-120ms", settleMs = 120) { OnboardingScreen(AccountFixtures.API, onComplete = {}) }

    /** Reduced motion: the first frame is the settled page. */
    @Test fun onboardingReduced() =
        render("account-onboarding-1-reduced-first-frame", settleMs = 0, reducedMotion = true) { OnboardingScreen(AccountFixtures.API, onComplete = {}) }

    // ---- Setup ------------------------------------------------------------------------------------------------------

    @Test fun setupWorking() = render("account-setup-working") { SetupScreen(SetupState.Working, onContinue = {}) }
    @Test fun setupFailed() = render("account-setup-failed") { SetupScreen(SetupState.Failed(AppMessages.NO_CONNECTION), onContinue = {}) }
    @Test fun setupDeleted() = render("account-setup-deleted") { SetupScreen(SetupState.Deleted, onContinue = {}) }

    // ---- The update page and Report a problem (DECISIONS D15) ------------------------------------------------------

    @Test fun update() = render("account-update") { UpdateScreen(onOpenStore = {}) }
    @Test fun update360Scale20() = render("account-update-360-scale2.0", widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f) {
        UpdateScreen(onOpenStore = {})
    }

    @Test fun reportProblem() = render("account-report-problem") {
        ReportProblemRow(onSend = { _, _ -> }, initiallyOpen = true, initialText = "The chart on the Coca-Cola page stays empty.")
    }
    @Test fun reportProblem360Scale20() =
        render("account-report-problem-360-scale2.0", widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f) {
            ReportProblemRow(onSend = { _, _ -> }, initiallyOpen = true, initialText = "The chart on the Coca-Cola page stays empty.")
        }
    @Test fun setupDeleted360Scale20() = render("account-setup-deleted-360-scale2.0", widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f) {
        SetupScreen(SetupState.Deleted, onContinue = {})
    }

    // ---- Recovery code ----------------------------------------------------------------------------------------------

    @Composable
    private fun Code(shown: Boolean = false, typing: Boolean = false, backedUp: Boolean = true) =
        Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) {
            RecoveryCodeSection(AccountFixtures.CODE, backedUp, onUse = { _, _ -> }, initiallyShown = shown, initiallyTyping = typing)
        }

    @Test fun codeHidden() = render("account-code-not-backed-up") { Code(backedUp = false) }
    @Test fun codeShown() = render("account-code-shown") { Code(shown = true) }
    @Test fun codeTyping() = render("account-code-typing") { Code(typing = true) }
    @Test fun codeShown360Scale20() = render("account-code-shown-360-scale2.0", widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f) { Code(shown = true) }

    // ---- You (5.22) -----------------------------------------------------------------------------------------------

    private val youPage = PhoneSpec.FULL_PAGE_HEIGHT_DP + PhoneSpec.FULL_PAGE_HEIGHT_DP / 3

    @Test fun you() = render("account-you") { AccountFixtures.You() }
    @Test fun youFullPage() = render("account-you-full", heightDp = youPage) { AccountFixtures.You() }
    @Test fun youReviewFullPage() = render("account-you-review-full", heightDp = youPage) { AccountFixtures.You(withReview = true, showDeveloperOptions = true) }

    /**
     * The settings drive the palette (5.22): each render runs in the opposite harness theme, and the frame follows
     * the selected Theme segment instead (file suffix = the harness theme it overrides). Colour-blind switches the
     * swatches to blue and clay; reduce motion is on in that one, and the theme around it runs reduced.
     */
    private fun youSetting(name: String, harness: PreviewTheme, prefs: AppearancePrefs) {
        val files = renderScreen(name, themes = listOf(harness)) { AccountFixtures.WithFixedTime { AccountFixtures.YouWithAppearance(prefs) } }
        files.forEach { assertTrue("${it.name} was not written", it.isFile && it.length() > 0) }
    }

    @Test fun youSetLight() = youSetting("account-you-set-light-from", PreviewTheme.DARK, AppearancePrefs(themeMode = ThemeMode.Light))
    @Test fun youSetDark() = youSetting("account-you-set-dark-from", PreviewTheme.LIGHT, AppearancePrefs(themeMode = ThemeMode.Dark))
    @Test fun youSetColourBlind() = youSetting(
        "account-you-set-light-colour-blind-from",
        PreviewTheme.DARK,
        AppearancePrefs(themeMode = ThemeMode.Light, upDown = UpDownScheme.ColourBlind, reduceMotion = true),
    )

    @Test fun youNotificationsOff() = render("account-you-notifications-off") {
        AccountFixtures.You(notificationsEnabled = false, notesList = emptyList())
    }

    @Test fun youScale13() = render("account-you-scale1.3", fontScale = 1.3f) { AccountFixtures.You() }

    @Test fun you360Scale20() =
        render("account-you-360-scale2.0-full", widthDp = PhoneSpec.NARROW_WIDTH_DP, heightDp = youPage * 2, fontScale = 2f) {
            AccountFixtures.You(withReview = true)
        }

    @Test fun deleteDialog() = render("account-delete-dialog") {
        Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) { DeleteAccountControl(onDelete = {}, initiallyOpen = true) }
    }

    @Test fun deleteDialogConfirmed() = render("account-delete-dialog-typed") {
        Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) {
            DeleteAccountControl(onDelete = {}, initiallyOpen = true, initialConfirmText = "DELETE")
        }
    }

    @Test fun deleteDialog360Scale20() = render("account-delete-dialog-360-scale2.0", widthDp = PhoneSpec.NARROW_WIDTH_DP, fontScale = 2f) {
        Box(Modifier.fillMaxSize().padding(ThesisSpace.gutter)) { DeleteAccountControl(onDelete = {}, initiallyOpen = true) }
    }
}
