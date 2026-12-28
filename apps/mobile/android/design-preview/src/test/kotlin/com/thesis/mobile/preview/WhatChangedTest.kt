package com.thesis.mobile.preview

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.preview.fixtures.NamesFixtures
import com.thesis.mobile.ui.copy.WhatChangedCopy
import com.thesis.mobile.ui.screens.NameScreen
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** "What changed" on the company page (DECISIONS D34). */
class WhatChangedTest {
    @get:Rule
    val rule = createComposeRule()

    private val did = mutableListOf<String>()

    private fun show(view: WhatChangedView?) = rule.setContent {
        NamesFixtures.Clocked {
            ThesisTheme(mode = ThemeMode.Light, reduceMotion = true) {
                NameScreen(
                    padding = PaddingValues(),
                    ticker = "AAPL",
                    detail = NamesFixtures.detail.copy(ticker = "AAPL", whatChanged = view),
                    following = true,
                    now = NamesFixtures.now,
                    onBack = {},
                    onUpdateReport = { did += "update $it" },
                    onOpenReport = { did += "open $it" },
                    onCompareReports = { a, b -> did += "compare $a $b" },
                )
            }
        }
    }

    @Test
    fun theButtonStartsTheDeepDiveOnTheNewerPeriod() {
        show(WhatChangedRenders.APPLE)
        rule.onNodeWithText("Three things changed since your last Deep Dive.").assertExists()
        rule.onNodeWithText("Up to date").assertDoesNotExist()
        rule.onNodeWithContentDescription("New warning", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("Update my analysis · €4.99").performClick()
        rule.runOnIdle { assertEquals(listOf("update 2026-Q3"), did) }
    }

    @Test
    fun withoutADeepDiveToGetThereIsNoButton() {
        show(WhatChangedRenders.APPLE.copy(isAvailable = false))
        rule.onNodeWithText("Three things changed since your last Deep Dive.").assertExists()
        rule.onNodeWithText(WhatChangedCopy.UPDATE, substring = true).assertDoesNotExist()
    }

    @Test
    fun withBothItOpensAndCompares() {
        show(WhatChangedRenders.APPLE.copy(afterReportId = "r-2"))
        rule.onNodeWithText("Open Q3 2026").performClick()
        rule.onNodeWithText(WhatChangedCopy.COMPARE).performClick()
        rule.onNodeWithText(WhatChangedCopy.UPDATE, substring = true).assertDoesNotExist()
        rule.runOnIdle { assertEquals(listOf("open r-2", "compare r-1 r-2"), did) }
    }
}
