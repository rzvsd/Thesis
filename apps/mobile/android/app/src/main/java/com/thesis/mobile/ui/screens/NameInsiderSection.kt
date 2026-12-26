package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import com.thesis.mobile.model.CompanyInsidersView
import com.thesis.mobile.model.InsiderGroupView
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.RowPosition
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.rowGroupSegment
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.InsiderCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** How many jobs show before "Show all". */
internal const val INSIDER_GROUPS_SHOWN = 4

/** The two caption lines of a row: what was traded, then how and when. */
internal fun insiderCaption(group: InsiderGroupView, fmt: Fmt): String = listOf(
    InsiderCopy.trade(group.bought, group.times, Fmt.number(group.shares), group.value?.let { Fmt.money(it) }),
    InsiderCopy.detail(group.plannedTimes, group.times, parseDay(group.lastOn)?.let(fmt::shortDate) ?: group.lastOn),
).joinToString("\n")

/** Boss trades: who, by job, bought or sold the company's shares; each row opens the newest report on sec.gov. */
@Composable
internal fun CompanyInsiderSection(insiders: CompanyInsidersView) {
    val fmt = LocalFmt.current
    val p = LocalThesisPalette.current
    val uriHandler = LocalUriHandler.current
    val groups = insiders.groups
    if (insiders.reading) {
        SectionHeader(kicker = InsiderCopy.KICKER, headline = InsiderCopy.READING_HEADLINE, deck = InsiderCopy.READING)
        return
    }
    if (groups.isEmpty() && insiders.secUnavailable) {
        SectionHeader(kicker = InsiderCopy.KICKER, headline = InsiderCopy.NOT_READ_HEADLINE, deck = InsiderCopy.NOT_READ)
        return
    }
    SectionHeader(
        kicker = InsiderCopy.KICKER,
        headline = InsiderCopy.headline(insiders.boughtTimes, insiders.soldTimes),
        deck = InsiderCopy.DECK,
    )
    if (groups.isNotEmpty()) {
        var all by rememberSaveable(insiders.ticker) { mutableStateOf(false) }
        val shown = if (all) groups else groups.take(INSIDER_GROUPS_SHOWN)
        Spacer(Modifier.height(ThesisSpace.l))
        Column {
            shown.forEachIndexed { i, group ->
                ActionRow(
                    icon = null,
                    title = group.job,
                    caption = insiderCaption(group, fmt),
                    external = group.url != null,
                    // A phone without a browser has nothing to open it with; the row then does nothing.
                    onClick = { group.url?.let { url -> runCatching { uriHandler.openUri(url) } } },
                    modifier = Modifier.rowGroupSegment(RowPosition.of(i, shown.size)),
                )
            }
        }
        if (groups.size > INSIDER_GROUPS_SHOWN) {
            Spacer(Modifier.height(ThesisSpace.xs))
            TextAction(if (all) CompanyCopy.SHOW_FEWER else CompanyCopy.showAll(groups.size), { all = !all })
        }
        Spacer(Modifier.height(ThesisSpace.s))
        Text(InsiderCopy.HOW_TO_READ, style = ThesisType.caption, color = p.muted)
    }
    val note = if (insiders.secUnavailable) InsiderCopy.SEC_DOWN else InsiderCopy.PARTIAL.takeIf { insiders.partial }
    if (note != null) {
        Spacer(Modifier.height(ThesisSpace.s))
        Text(note, style = ThesisType.caption, color = p.muted)
    }
}
