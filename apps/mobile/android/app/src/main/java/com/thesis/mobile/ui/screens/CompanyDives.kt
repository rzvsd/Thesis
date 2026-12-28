package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.tickerKey
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.Instant

/** All Deep Dives of one company, the newest period first; [openedAt] is when any of them was last opened. */
@Immutable
internal data class CompanyDives(val ticker: String, val dives: List<ReportHistoryItem>, val openedAt: Instant?)

/**
 * [rows] (one per filing, [historyRows]) put together by company, the company opened last first. One without a ticker stays,
 * under an empty one: a Deep Dive never leaves the list.
 */
internal fun companyDives(
    rows: List<ReportHistoryItem>,
    periods: Map<String, String>,
    openedAt: (ReportHistoryItem) -> Instant? = ::builtAt,
): List<CompanyDives> =
    rows.filter { it.type == TYPE_DEEP_DIVE }
        .distinctBy { it.reportId }
        .groupBy { tickerKey(it.ticker.orEmpty()) }
        .values
        .map { dives ->
            CompanyDives(
                ticker = dives.first().ticker.orEmpty().trim().uppercase(),
                dives = dives.sortedWith(newestPeriodLast(periods).reversed()),
                openedAt = dives.mapNotNull(openedAt).maxOrNull(),
            )
        }
        .sortedWith(compareByDescending<CompanyDives> { it.openedAt ?: Instant.MIN }.thenBy { it.ticker })

/** One company in "Your Deep Dives": how many Deep Dives it has and on which periods. */
@Composable
internal fun CompanyDivesRow(
    company: CompanyDives,
    name: String?,
    periods: Map<String, String>,
    hasNote: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val fmt = LocalFmt.current
    ResearchRow(
        icon = ThesisIcons.DeepDive,
        title = company.ticker,
        aside = name,
        line2 = ResearchCopy.divesLine(company.dives.size, company.dives.mapNotNull { periodDisplay(periods[it.reportId]) }),
        hasNote = hasNote,
        trailing = company.openedAt?.let(fmt::relative)?.let(ResearchCopy::keepTogether),
        onClick = onOpen,
        modifier = modifier,
    )
}

/** One Deep Dive under its company, which the heading names already: the period first, then when it was last opened. */
@Composable
internal fun DiveRow(
    item: ReportHistoryItem,
    period: String?,
    openedAt: Instant?,
    hasNote: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    onBounds: ((Rect) -> Unit)? = null,
    selection: RowSelection? = null,
    onLongClick: (() -> Unit)? = null,
) {
    val fmt = LocalFmt.current
    ResearchRow(
        icon = ThesisIcons.DeepDive,
        title = ResearchCopy.diveTitle(periodDisplay(period), fullYear = filingKeyOf(period)?.annual == true),
        line2 = openedAt?.let { ResearchCopy.lastOpened(fmt.relative(it)) },
        hasNote = hasNote,
        onClick = onOpen,
        modifier = modifier,
        onBoundsCaptured = onBounds,
        selection = selection,
        onLongClick = onLongClick,
        onLongClickLabel = if (onLongClick != null) item.ticker?.uppercase()?.let(ResearchCopy::openName) else null,
    )
}

/** Every Deep Dive the person has on one company, and the way to one on another year or quarter. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CompanyDivesSheet(
    company: CompanyDives,
    name: String?,
    periods: Map<String, String>,
    noted: Set<String>,
    openedAt: (ReportHistoryItem) -> Instant?,
    onOpen: (ReportHistoryItem) -> Unit,
    onAnotherPeriod: () -> Unit,
    onDismiss: () -> Unit,
) {
    ThesisSheet(onDismissRequest = onDismiss, title = name?.let { "${company.ticker} · $it" } ?: company.ticker) {
        CompanyDivesList(company, periods, noted, openedAt, onOpen, onAnotherPeriod, Modifier.weight(1f, fill = false))
    }
}

/** The content of [CompanyDivesSheet]: the list scrolls, the button under it stays in sight. */
@Composable
internal fun CompanyDivesList(
    company: CompanyDives,
    periods: Map<String, String>,
    noted: Set<String>,
    openedAt: (ReportHistoryItem) -> Instant?,
    onOpen: (ReportHistoryItem) -> Unit,
    onAnotherPeriod: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Text(ResearchCopy.yoursLine(company.dives.size), style = ThesisType.bodySmall, color = LocalThesisPalette.current.ink2)
    Spacer(Modifier.height(ThesisSpace.m))
    Column(modifier.verticalScroll(rememberScrollState())) {
        RowGroup {
            company.dives.forEach { item ->
                row(LeadingRowDividerInset) {
                    DiveRow(
                        item = item,
                        period = periods[item.reportId],
                        openedAt = openedAt(item),
                        hasNote = item.reportId in noted,
                        onOpen = { onOpen(item) },
                    )
                }
            }
        }
    }
    Spacer(Modifier.height(ThesisSpace.m))
    SecondaryButton(PeriodCopy.ANOTHER, onAnotherPeriod, Modifier.fillMaxWidth(), leadingIcon = ThesisIcons.Small.Scheduled)
}
