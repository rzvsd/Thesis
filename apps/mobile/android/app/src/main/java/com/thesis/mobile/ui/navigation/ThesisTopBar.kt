package com.thesis.mobile.ui.navigation

import androidx.compose.runtime.Composable
import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.ui.components.ThesisIconButton
import com.thesis.mobile.ui.components.ThesisTopBar
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.icons.ThesisIcons
import java.time.LocalDate
import java.time.OffsetDateTime

/**
 * Root top bar of the four tabs (DESIGN-DIRECTION 5.5, kit `ThesisTopBar` 3 #3): the `THESIS` brand on the left,
 * Search and the Settings gear on the right (a letter in a circle said nothing to a new user). The bell is gone
 * (Alerts is a tab). The gear has no selected tint (accent is the brand's, 2.8).
 */
@Composable
fun ShellRootTopBar(
    onOpenSearch: () -> Unit,
    onOpenProfile: () -> Unit,
    collapsed: Boolean = false,
    overHero: Boolean = false
) {
    ThesisTopBar(
        collapsed = collapsed,
        overHero = overHero,
        actions = {
            ThesisIconButton(ThesisIcons.Search, contentDescription = "Search", onClick = onOpenSearch)
            ThesisIconButton(ThesisIcons.Settings, contentDescription = Words.SETTINGS, onClick = onOpenProfile)
        }
    )
}

/**
 * Top bar of a pushed screen that has no header of its own: back and the [title] (none when blank, because the
 * screen carries its own headline: no repeated words, rubric V3).
 *
 * Both shell bars are transparent at rest and fade in their background and hairline once content scrolls under
 * them ([collapsed], 200 ms, 4.4); over a HeroBand ([overHero]) they read the hero palette until they collapse.
 */
@Composable
fun ThesisBackTopBar(title: String, onBack: () -> Unit, collapsed: Boolean = false, overHero: Boolean = false) {
    ThesisTopBar(
        title = title.ifBlank { null },
        onBack = onBack,
        titleAlwaysVisible = title.isNotBlank(),
        collapsed = collapsed,
        overHero = overHero
    )
}

/**
 * Ticker -> War Room id for names inside their earnings window. The window comes from the
 * earnings War Room alerts the server already sends (event date, else alert date):
 * from 3 days before to 7 days after.
 */
fun warRoomsInEarningsWindow(
    alerts: List<AlertLedgerItemView>,
    today: LocalDate = LocalDate.now()
): Map<String, String> =
    alerts
        .asSequence()
        .filter { it.notificationType == "earnings_war_room" }
        .mapNotNull { alert ->
            val ticker = alert.ticker?.trim()?.uppercase()?.ifBlank { null } ?: return@mapNotNull null
            val warRoomId = alert.warRoomId?.trim()?.ifBlank { null } ?: return@mapNotNull null
            val anchor = parseDay(alert.eventDate) ?: parseDay(alert.createdAt) ?: return@mapNotNull null
            if (today.isBefore(anchor.minusDays(3)) || today.isAfter(anchor.plusDays(7))) {
                return@mapNotNull null
            }
            Triple(ticker, warRoomId, alert.createdAt)
        }
        .sortedBy { it.third }
        .associate { (ticker, warRoomId, _) -> ticker to warRoomId }

private fun parseDay(raw: String?): LocalDate? {
    val value = raw?.trim()?.ifBlank { null } ?: return null
    return runCatching { LocalDate.parse(value.take(10)) }.getOrNull()
        ?: runCatching { OffsetDateTime.parse(value).toLocalDate() }.getOrNull()
}
