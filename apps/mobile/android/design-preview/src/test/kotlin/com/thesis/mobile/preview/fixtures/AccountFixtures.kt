package com.thesis.mobile.preview.fixtures

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.ConvictionInsightCardView
import com.thesis.mobile.model.ConvictionInsightFindingView
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.NotificationPreferenceView
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.DeleteAccountControl
import com.thesis.mobile.ui.screens.SettingsScreen
import com.thesis.mobile.ui.components.pageBackground
import com.thesis.mobile.ui.shell.AppearancePrefs
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisPalette
import com.thesis.mobile.ui.theme.ThemeMode
import com.thesis.mobile.ui.theme.ThesisTheme
import androidx.compose.foundation.layout.PaddingValues
import java.time.Clock
import java.time.Instant
import java.time.ZoneId

/** Fixture data for the account and entry screens (WP-G): You, Setup, Delete my data. */
object AccountFixtures {
    val zone: ZoneId = ZoneId.of("America/New_York")
    val now: Instant = Instant.parse("2026-11-25T12:30:00Z")
    val clock: Clock = Clock.fixed(now, zone)
    val fmt = Fmt(clock, zone, is24h = true)

    const val API = "https://api.example.invalid"
    const val CODE = "7K2M9QXA0123456789ABCDEFGH"

    /** Every kind the server sends. */
    val notificationPreferences = listOf(
        NotificationPreferenceView("earnings_preview", enabled = true),
        NotificationPreferenceView("earnings_war_room", enabled = true),
        NotificationPreferenceView("contrarian_alert", enabled = true, quietUntil = "2026-11-26T14:00:00Z"),
        NotificationPreferenceView("kill_switch", enabled = true),
        NotificationPreferenceView("freshness_decay", enabled = true),
        NotificationPreferenceView("morning_exception_briefing", enabled = false),
        NotificationPreferenceView("cross_name_propagation", enabled = true),
        NotificationPreferenceView("weekly_digest", enabled = true),
        NotificationPreferenceView("market_pulse_ready", enabled = true),
        NotificationPreferenceView("filing_change", enabled = true),
    )

    val notes = listOf(
        NoteTrailEntry("r-1", "AAPL", "Services margin is the story.", "2026-11-20T15:00:00Z", "FY2025", "Thesis intact."),
        NoteTrailEntry("r-2", "NVDA", "Watch the China line.", "2026-11-24T02:30:00Z", "Q3 FY2026", null),
        NoteTrailEntry("r-3", "AAPL", "Buyback pace slowed.", "2026-11-22T12:00:00Z", null, null),
    )

    val insights = listOf(
        ConvictionInsightCardView(
            insightId = "i-1",
            periodStart = "2026-10-01",
            periodEnd = "2026-10-31",
            insightType = "monthly_coherence",
            status = "ready",
            title = "Two of your names lean on the same customer",
            summary = "Apple and Broadcom both count on iPhone volumes; a soft cycle would test both theses at once.",
            findings = listOf(
                ConvictionInsightFindingView("overlap", "Shared exposure", "AAPL and AVGO: iPhone units drive both.", listOf("AAPL", "AVGO")),
                ConvictionInsightFindingView("drift", "Conviction ahead of evidence", "NVDA: your note is firmer than the last two filings.", listOf("NVDA")),
            ),
            generatedAt = "2026-11-01T09:00:00Z",
        ),
    )

    /** Pins dates and times (LocalFmt) to [now] in New York, so renders and tests do not depend on the clock. */
    @Composable
    fun WithFixedTime(content: @Composable () -> Unit) {
        CompositionLocalProvider(LocalFmt provides fmt, content = content)
    }

    /**
     * You with fixture data; the render and semantics tests override what they look at. [appearance] defaults to the
     * render's own theme (Light on paper, Dark on ink), so the Theme segment always names the page it is drawn on.
     */
    @Composable
    fun You(
        withReview: Boolean = false,
        appearance: AppearancePrefs = AppearancePrefs(
            themeMode = if (LocalThesisPalette.current.isLight) ThemeMode.Light else ThemeMode.Dark,
        ),
        onSetAppearance: (AppearancePrefs) -> Unit = {},
        notesList: List<NoteTrailEntry> = notes,
        onExportNotes: ((String, String) -> Unit)? = { _, _ -> },
        onSetNotifications: (Boolean) -> Unit = {},
        notificationsEnabled: Boolean = true,
        showDeveloperOptions: Boolean = false,
        padding: PaddingValues = PaddingValues(),
        backedUp: Boolean = true,
        onUseRecoveryCode: (String, (String?) -> Unit) -> Unit = { _, _ -> },
    ) {
        WithFixedTime {
            SettingsScreen(
                padding = padding,
                currentApiBaseUrl = API,
                convictionInsights = if (withReview) insights else emptyList(),
                convictionInsightsError = null,
                recoveryCode = CODE,
                recoveryCodeBackedUp = backedUp,
                notificationsEnabled = notificationsEnabled,
                biometricSupported = true,
                biometricLockEnabled = false,
                notificationPreferences = notificationPreferences,
                onSetNotifications = onSetNotifications,
                onSetBiometricLockEnabled = {},
                onSetNotificationPreference = { _, _ -> },
                onSaveApiBaseUrl = {},
                onRefreshConvictionInsights = {},
                onUseRecoveryCode = onUseRecoveryCode,
                showDeveloperOptions = showDeveloperOptions,
                deleteAccountSection = { DeleteAccountControl(onDelete = {}) },
                appearance = appearance,
                onSetAppearance = onSetAppearance,
                notes = notesList,
                onExportNotes = onExportNotes,
                onImportHoldings = {},
                onSendMessage = { _, done -> done(null) },
                clock = clock,
            )
        }
    }

    /**
     * You as the app hosts it: the appearance settings drive the theme around the screen (mode, up/down colours,
     * reduced motion), and changing one recomposes with the new palette, as ThesisApp does with the stored prefs.
     * The page background is redrawn inside, so the whole frame follows the setting, not the render's own theme.
     */
    @Composable
    fun YouWithAppearance(
        initial: AppearancePrefs,
        onPalette: (ThesisPalette) -> Unit = {},
    ) {
        var appearance by remember { mutableStateOf(initial) }
        ThesisTheme(mode = appearance.themeMode, upDown = appearance.upDown, reduceMotion = appearance.reduceMotion) {
            onPalette(LocalThesisPalette.current)
            Box(Modifier.fillMaxSize().pageBackground(LocalThesisPalette.current)) {
                You(appearance = appearance, onSetAppearance = { appearance = it })
            }
        }
    }
}
