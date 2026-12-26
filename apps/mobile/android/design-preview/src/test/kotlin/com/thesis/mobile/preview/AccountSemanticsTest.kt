package com.thesis.mobile.preview

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SkikoComposeUiTest
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import com.thesis.mobile.preview.fixtures.AccountFixtures
import com.thesis.mobile.model.RecoveryCode
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.AppMessages
import com.thesis.mobile.ui.screens.DeleteAccountControl
import com.thesis.mobile.ui.screens.OnboardingScreen
import com.thesis.mobile.ui.screens.RecoveryCodeSection
import com.thesis.mobile.ui.screens.ReportProblemRow
import com.thesis.mobile.ui.screens.SetupScreen
import com.thesis.mobile.ui.screens.UpdateScreen
import com.thesis.mobile.ui.shell.AppearancePrefs
import com.thesis.mobile.ui.shell.SetupState
import com.thesis.mobile.ui.theme.InkDark
import com.thesis.mobile.ui.theme.PaperLight
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisPalette
import com.thesis.mobile.ui.theme.withUpDown
import com.thesis.mobile.ui.theme.ThesisTheme
import com.thesis.mobile.ui.theme.UpDownScheme
import androidx.compose.ui.unit.Density
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/**
 * Account and entry semantics (WP-G; section 6.0 rule 7, rubric A1 to A3): 48 dp targets, labelled fields, headings, announced status lines, switch and radio roles, and the gates that protect
 * deletion and a typed recovery code (disabled until the rule holds).
 */
class AccountSemanticsTest {

    @get:Rule
    val rule = createComposeRule()

    private fun set(content: @Composable () -> Unit) {
        rule.setContent { ThesisTheme(mode = ThemeMode.Light) { AccountFixtures.WithFixedTime(content) } }
    }

    /**
     * A text field by its label. Matched on EditableText, not on the SetText action: since Compose 1.7 (PR-4a,
     * compose-bom 2025.04.00) a disabled or read-only field no longer exposes SetText.
     */
    private fun field(label: String) =
        rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.EditableText) and hasText(label, substring = true))

    // ---- Legal -----------------------------------------------------------------------------------------------------

    @Test
    fun `the legal lead is one TalkBack stop before the two links`() {
        set { OnboardingScreen(AccountFixtures.API, onComplete = {}) }
        rule.onNodeWithText(AccountCopy.TERMS).assertTouchTargetAtLeast()
        rule.onNodeWithText(AccountCopy.PRIVACY).assertTouchTargetAtLeast()
        // A3: the lead flows word by word on screen, but reads as one sentence, not one stop per word.
        rule.onAllNodesWithText(AccountCopy.LEGAL_LEAD).assertCountEquals(1)
        AccountCopy.LEGAL_LEAD.split(' ').forEach { word -> rule.onAllNodesWithText(word).assertCountEquals(0) }
        val lead = rule.onNodeWithText(AccountCopy.LEGAL_LEAD).fetchSemanticsNode().boundsInRoot
        val terms = rule.onNodeWithText(AccountCopy.TERMS).fetchSemanticsNode().boundsInRoot
        // Same line (overlapping rows: TalkBack reads left to right) or a line above.
        assertTrue(
            "the lead ($lead) comes before the Terms link ($terms)",
            lead.bottom <= terms.top || (lead.top < terms.bottom && lead.left < terms.left),
        )
    }

    @Test
    fun `at 2_0x on 360 dp every onboarding title and lede show without scrolling`() =
        onboardingWordsFirst(PhoneSpec.HEIGHT_DP, wholeLede = true)

    @Test
    fun `at 2_0x on a short 360 dp phone every onboarding title shows and its lede starts on screen`() =
        onboardingWordsFirst(SHORT_PHONE_HEIGHT_DP, wholeLede = false)

    /**
     * The fragment gives way: when it and the words do not fit, the words come first and the fragment follows, so
     * the title (and the lede, or on a short phone its start) shows on every page without scrolling.
     */
    @OptIn(ExperimentalTestApi::class)
    private fun onboardingWordsFirst(heightDp: Int, wholeLede: Boolean) {
        val density = PhoneSpec.density
        val width = (PhoneSpec.NARROW_WIDTH_DP * density).toInt()
        val height = (heightDp * density).toInt()
        SkikoComposeUiTest(width = width, height = height, density = Density(density, fontScale = 2f)).runTest {
            var page by mutableStateOf(0)
            setContent {
                ThesisTheme(mode = ThemeMode.Light) {
                    androidx.compose.runtime.key(page) { OnboardingScreen(AccountFixtures.API, onComplete = {}, initialPage = page) }
                }
            }
            listOf(
                AccountCopy.ONBOARDING_FOLLOW_TITLE to AccountCopy.ONBOARDING_FOLLOW_LEDE,
                AccountCopy.ONBOARDING_THESIS_TITLE to AccountCopy.ONBOARDING_THESIS_LEDE,
                AccountCopy.ONBOARDING_TOOLS_TITLE to AccountCopy.ONBOARDING_TOOLS_LEDE,
                AccountCopy.ONBOARDING_DIVE_TITLE to AccountCopy.ONBOARDING_DIVE_LEDE,
            ).forEachIndexed { i, (title, lede) ->
                page = i
                waitForIdle()
                mainClock.advanceTimeBy(2_000)
                for (text in listOf(title, lede)) {
                    val node = onNodeWithText(text).fetchSemanticsNode()
                    val b = node.boundsInWindow
                    val whole = text == title || wholeLede
                    assertTrue(
                        "page ${i + 1}: \"${text.take(24)}\" (${node.size}) shows only $b in the ${width}x$height window",
                        if (whole) b.height >= node.size.height - 1 else b.height >= node.size.height / 3,
                    )
                }
            }
        }
    }

    // ---- Setup and recovery code ----------------------------------------------------------------------------------

    @Test
    fun `setup says why it failed and tries again`() {
        var tries = 0
        set { SetupScreen(SetupState.Failed(AppMessages.NO_CONNECTION), onContinue = { tries++ }) }
        rule.onNodeWithText(AppMessages.NO_CONNECTION).assertIsLiveRegion()
        rule.onNodeWithText(AccountCopy.SETUP_RETRY).assertTouchTargetAtLeast().performClick()
        assertEquals(1, tries)
    }

    @Test
    fun `the recovery code shows only after a tap`() {
        set { RecoveryCodeSection(AccountFixtures.CODE, backedUp = false, onUse = { _, _ -> }) }
        val shown = RecoveryCode.display(AccountFixtures.CODE)
        rule.onAllNodesWithText(shown).assertCountEquals(0)
        rule.onNodeWithText(AccountCopy.CODE_NOT_BACKED_UP, substring = true).assertExists()
        rule.onNodeWithText(AccountCopy.CODE_SHOW, substring = true).performClick()
        rule.onNodeWithText(shown).assertExists()
        rule.assertAllTouchTargetsAtLeast()
    }

    @Test
    fun `another code is sent only when complete, and a refusal is said in place`() {
        val used = mutableListOf<String>()
        set {
            RecoveryCodeSection(AccountFixtures.CODE, backedUp = true, onUse = { typed, done ->
                used += typed
                done("We do not know that code.")
            }, initiallyTyping = true)
        }
        val confirm = rule.onNode(hasClickAction() and hasText(AccountCopy.CODE_USE_CONFIRM))
        confirm.assertIsNotEnabled()
        field(AccountCopy.CODE_FIELD).performTextInput("7k2m-9qxa")
        confirm.assertIsNotEnabled()
        field(AccountCopy.CODE_FIELD).performTextInput("-0123-4567-89ab-cdef-gh")
        confirm.assertIsEnabled().performClick()
        rule.waitForIdle()
        assertEquals(1, used.size)
        rule.onNodeWithText("We do not know that code.", substring = true).assertExists()
    }

    // ---- The update page and Report a problem (DECISIONS D15) ------------------------------------------------------

    @Test
    fun `the update page has one heading and one button to the store`() {
        var opens = 0
        set { UpdateScreen(onOpenStore = { opens++ }) }
        rule.onNodeWithText(AccountCopy.UPDATE_TITLE).assertExists()
        rule.onNodeWithText(AccountCopy.UPDATE_BODY).assertExists()
        rule.onNodeWithText(AccountCopy.UPDATE_BUTTON).assertTouchTargetAtLeast().performClick()
        assertEquals(1, opens)
    }

    @Test
    fun `a message is sent only when something is typed, and a failure keeps the text`() {
        val sent = mutableListOf<String>()
        var answer: String? = "No connection."
        set { ReportProblemRow(onSend = { text, done -> sent += text; done(answer) }) }
        rule.onNodeWithText(AccountCopy.REPORT_PROBLEM).assertTouchTargetAtLeast().performClick()
        rule.onNodeWithText(AccountCopy.REPORT_PROBLEM_BODY).assertExists()
        val send = rule.onNode(hasClickAction() and hasText(AccountCopy.REPORT_PROBLEM_SEND))
        send.assertIsNotEnabled()
        field(AccountCopy.REPORT_PROBLEM_FIELD).performTextInput("   ")
        send.assertIsNotEnabled()
        field(AccountCopy.REPORT_PROBLEM_FIELD).performTextInput("The chart stays empty.")
        send.assertIsEnabled().performClick()
        rule.waitForIdle()
        assertEquals(1, sent.size)
        rule.onNodeWithText("No connection.", substring = true).assertExists()
        rule.onNodeWithText("The chart stays empty.", substring = true).assertExists()

        // The second try works: the box closes and the next one starts empty.
        answer = null
        send.performClick()
        rule.waitForIdle()
        assertEquals(2, sent.size)
        rule.onAllNodesWithText(AccountCopy.REPORT_PROBLEM_BODY).assertCountEquals(0)
    }

    @Test
    fun `a message cannot grow past the limit`() {
        val sent = mutableListOf<String>()
        set { ReportProblemRow(onSend = { text, done -> sent += text; done(null) }, initiallyOpen = true) }
        field(AccountCopy.REPORT_PROBLEM_FIELD).performTextInput("a".repeat(AccountCopy.REPORT_PROBLEM_MAX + 50))
        rule.onNodeWithText(AccountCopy.reportProblemLeft(0)).assertExists()
        rule.onNode(hasClickAction() and hasText(AccountCopy.REPORT_PROBLEM_SEND)).performClick()
        rule.waitForIdle()
        assertEquals(AccountCopy.REPORT_PROBLEM_MAX, sent.single().length)
    }

    // ---- Delete account -------------------------------------------------------------------------------------------

    @Test
    fun `delete stays disabled until DELETE is typed`() {
        var deletes = 0
        set { DeleteAccountControl(onDelete = { deletes++ }) }
        rule.onNodeWithText(AccountCopy.DELETE_ACCOUNT).assertTouchTargetAtLeast().performClick()
        val confirm = rule.onNode(hasClickAction() and hasText(AccountCopy.DELETE_CONFIRM))
        confirm.assertIsNotEnabled()
        field(AccountCopy.DELETE_CONFIRM_LABEL).performTextInput("delete")
        confirm.assertIsNotEnabled()
        confirm.performClick()
        assertEquals(0, deletes)
        field(AccountCopy.DELETE_CONFIRM_LABEL).performTextClearance()
        field(AccountCopy.DELETE_CONFIRM_LABEL).performTextInput("DELETE")
        confirm.assertIsEnabled().performClick()
        rule.waitForIdle()
        assertEquals(1, deletes)
    }

    @OptIn(ExperimentalTestApi::class)
    @Test
    fun `at 2_0x on 360 dp the delete dialog keeps the DELETE field and both actions on screen`() {
        // A4: the dialog's window is the phone's (360 x 640 dp, a short phone, at 2.0x font), so the body has to
        // scroll while the DELETE field, "Delete permanently" and "Cancel" stay pinned inside the window, untouched
        // (no scrolling first), empty or typed.
        val density = PhoneSpec.density
        val width = (PhoneSpec.NARROW_WIDTH_DP * density).toInt()
        val height = (SHORT_PHONE_HEIGHT_DP * density).toInt()
        SkikoComposeUiTest(width = width, height = height, density = Density(density, fontScale = 2f)).runTest {
            setContent { ThesisTheme(mode = ThemeMode.Light) { DeleteAccountControl(onDelete = {}, initiallyOpen = true) } }
            waitForIdle()
            fun onScreen(matcher: SemanticsMatcher, label: String) {
                val node = onNode(matcher).assertIsDisplayed().fetchSemanticsNode()
                // boundsInWindow is clipped to the window: a node pushed past its edge comes back shorter than itself.
                val b = node.boundsInWindow
                assertTrue(
                    "$label (${node.size}) shows only $b in the ${width}x$height window",
                    b.height >= node.size.height - 1 && b.width >= node.size.width - 1,
                )
            }
            val confirmField = hasSetTextAction() and hasText(AccountCopy.DELETE_CONFIRM_LABEL, substring = true)
            onScreen(confirmField, AccountCopy.DELETE_CONFIRM_LABEL)
            onScreen(hasClickAction() and hasText(AccountCopy.DELETE_CONFIRM), AccountCopy.DELETE_CONFIRM)
            onScreen(hasClickAction() and hasText(AccountCopy.DELETE_CANCEL), AccountCopy.DELETE_CANCEL)
            onNode(confirmField).performTextInput(AccountCopy.DELETE_CONFIRM_WORD)
            waitForIdle()
            onNode(hasClickAction() and hasText(AccountCopy.DELETE_CONFIRM)).assertIsEnabled()
            onScreen(confirmField, AccountCopy.DELETE_CONFIRM_LABEL)
            onScreen(hasClickAction() and hasText(AccountCopy.DELETE_CONFIRM), AccountCopy.DELETE_CONFIRM)
            onScreen(hasClickAction() and hasText(AccountCopy.DELETE_CANCEL), AccountCopy.DELETE_CANCEL)
        }
    }

    // ---- Onboarding -----------------------------------------------------------------------------------------------

    @Test
    fun `onboarding pages forward, skips, and completes from the last page`() {
        var completed = 0
        set { OnboardingScreen(AccountFixtures.API, onComplete = { completed++ }) }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(AccountCopy.ONBOARDING_FOLLOW_TITLE).assertIsHeading()
        rule.onNodeWithContentDescription("Page 1 of 4").assertExists()
        rule.onNodeWithText(AccountCopy.ONBOARDING_CONTINUE).performClick()
        rule.waitForIdle()
        rule.onNodeWithContentDescription("Page 2 of 4").assertExists()
        rule.onNodeWithText(AccountCopy.ONBOARDING_SKIP).performClick()
        assertEquals(1, completed)
    }

    @Test
    fun `last onboarding page offers get started and the disclaimer`() {
        var completed = 0
        set { OnboardingScreen(AccountFixtures.API, onComplete = { completed++ }, initialPage = 3) }
        rule.onNodeWithText(AccountCopy.DISCLAIMER).assertExists()
        rule.onNodeWithText(AccountCopy.ONBOARDING_START).performClick()
        assertEquals(1, completed)
    }

    @Test
    fun `the first welcome page labels its sample as an example`() {
        set { OnboardingScreen(AccountFixtures.API, onComplete = {}) }
        rule.onNodeWithText(AccountCopy.ONBOARDING_EXAMPLE).assertExists()
    }

    @Test
    fun `the picture of the tools is read as words, not as buttons`() {
        set { OnboardingScreen(AccountFixtures.API, onComplete = {}, initialPage = 2) }
        rule.onNodeWithContentDescription("Stress test", substring = true).assertExists()
        rule.onAllNodesWithText("Stress test").assertCountEquals(0)
    }

    // ---- You ------------------------------------------------------------------------------------------------------

    @Test
    fun `your notes stays hidden until the export is wired`() {
        set { AccountFixtures.You(onExportNotes = null) }
        // Your companies and Your data on a new phone are its neighbours: with them composed, Your notes would be too.
        rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(AccountCopy.SECTION_PORTFOLIO.uppercase()))
        rule.onNodeWithText(AccountCopy.SECTION_CODE.uppercase()).assertExists()
        rule.onAllNodesWithText(AccountCopy.SECTION_NOTES.uppercase()).assertCountEquals(0)
        rule.onAllNodesWithText(AccountCopy.NOTES_NONE).assertCountEquals(0)
    }

    @Test
    fun `you rows are switches and radios with headings, and appearance changes are reported`() {
        var appearance = AppearancePrefs()
        var notifications: Boolean? = null
        set {
            AccountFixtures.You(
                appearance = appearance,
                onSetAppearance = { appearance = it },
                onSetNotifications = { notifications = it },
            )
        }
        rule.assertAllTouchTargetsAtLeast()
        rule.onNodeWithText(AccountCopy.YOU_TITLE).assertIsHeading()
        rule.onNodeWithText(AccountCopy.SECTION_APPEARANCE.uppercase()).assertIsHeading()
        rule.onNodeWithText("Light").assertRole(Role.RadioButton).performClick()
        assertEquals(ThemeMode.Light, appearance.themeMode)
        rule.onNodeWithText("Colour-blind").performClick()
        assertEquals(UpDownScheme.ColourBlind, appearance.upDown)
        rule.onNodeWithText(AccountCopy.REDUCE_MOTION).assertRole(Role.Switch).assertIsOff().performClick()
        assertTrue(appearance.reduceMotion)
        rule.onNodeWithText(AccountCopy.NOTIFICATIONS_MASTER_SUB, substring = true).assertIsOn().performClick()
        assertEquals(false, notifications)
    }

    @Test
    fun `export my notes hands over the markdown file`() {
        var exported: Pair<String, String>? = null
        set { AccountFixtures.You(onExportNotes = { name, md -> exported = name to md }) }
        rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(AccountCopy.EXPORT_NOTES))
        rule.onNodeWithText(AccountCopy.EXPORT_NOTES).assertRole(Role.Button).assertTouchTargetAtLeast().performClick()
        val (name, md) = exported!!
        // Dated by the screen's injected clock (the fixture's 25 Nov 2026), not the machine's.
        assertEquals("thesis-notes-2026-11-25.md", name)
        assertTrue(md.contains("Exported 25 Nov 2026"))
        assertTrue(md.startsWith("# Thesis notes"))
        assertTrue(md.contains("## NVDA") && md.contains("## AAPL"))
    }

    @Test
    fun `the theme and up-down settings change the palette the screen is drawn with`() {
        val palettes = mutableListOf<ThesisPalette>()
        set { AccountFixtures.YouWithAppearance(AppearancePrefs(themeMode = ThemeMode.Dark), onPalette = { palettes += it }) }
        assertEquals(InkDark.bg, palettes.last().bg)
        rule.onNodeWithText("Light").performClick()
        rule.waitForIdle()
        assertEquals(PaperLight.bg, palettes.last().bg)
        rule.onNodeWithText("Light").assertIsSelected()
        val classicUp = palettes.last().upText
        rule.onNodeWithText("Colour-blind").performClick()
        rule.waitForIdle()
        assertEquals(PaperLight.withUpDown(UpDownScheme.ColourBlind).upText, palettes.last().upText)
        assertTrue(classicUp != palettes.last().upText)
    }

    private companion object {
        /** A short phone's window (360 x 640 dp class), shorter than the 915 dp renders. */
        const val SHORT_PHONE_HEIGHT_DP = 640
    }

    private fun hasRadio() = androidx.compose.ui.test.SemanticsMatcher.expectValue(
        androidx.compose.ui.semantics.SemanticsProperties.Role, Role.RadioButton,
    )
}
