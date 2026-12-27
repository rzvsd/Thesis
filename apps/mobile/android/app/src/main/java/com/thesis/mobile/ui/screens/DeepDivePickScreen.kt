package com.thesis.mobile.ui.screens

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import com.thesis.mobile.model.PeriodChoice
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.model.ReportPeriod
import com.thesis.mobile.ui.components.EmptyState
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.RunBar
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.SkeletonRow
import com.thesis.mobile.ui.components.TertiaryButton
import com.thesis.mobile.ui.components.ThesisRadio
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.StateCopy
import com.thesis.mobile.ui.motion.ShimmerHost
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.shell.DeepDiveKey
import com.thesis.mobile.ui.shell.PeriodsProblem
import com.thesis.mobile.ui.shell.PeriodsState
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** What the button of the picker does for the period that is picked. */
internal sealed interface PickAction {
    data class Get(val period: String) : PickAction
    data class Open(val reportId: String) : PickAction
    /** Its Deep Dive is being written. */
    data class Show(val period: String?) : PickAction
}

internal fun pickAction(period: String, newest: String?, owned: Map<String, String>, writing: DeepDiveKey?): PickAction = when {
    writing != null && isWriting(period, newest, writing) -> PickAction.Show(writing.period)
    else -> owned[period]?.let(PickAction::Open) ?: PickAction.Get(period)
}

/** A build without a period is one on the newest. */
private fun isWriting(period: String, newest: String?, writing: DeepDiveKey): Boolean = (writing.period ?: newest) == period

/** The quarters come first when the newest report is a quarter's, or when there is no year. */
internal fun startsOnQuarters(choices: PeriodChoices): Boolean =
    choices.quarters.isNotEmpty() && (choices.years.isEmpty() || ReportPeriod.parse(choices.newest)?.quarter != null)

/**
 * "Which Deep Dive?" (docs/rebuild/DECISIONS.md D21): the year or the quarter a new Deep Dive on [ticker] is about, the
 * newest one already picked. [periods] is null until they are asked for. [owned] is what the person has: period to
 * report id. [onStart] without a period asks for the newest one, for when the list cannot be loaded.
 */
@Composable
fun DeepDivePickScreen(
    ticker: String,
    periods: PeriodsState?,
    onStart: (period: String?) -> Unit,
    onOpen: (reportId: String) -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    companyName: String? = null,
    owned: Map<String, String> = emptyMap(),
    /** The build of this company that runs now. */
    writing: DeepDiveKey? = null,
    padding: PaddingValues = PaddingValues(),
) {
    val choices = periods?.choices?.takeIf { !it.isEmpty }
    var onQuarters by rememberSaveable { mutableStateOf<Boolean?>(null) }
    var pickedYear by rememberSaveable { mutableStateOf<String?>(null) }
    var pickedQuarter by rememberSaveable { mutableStateOf<String?>(null) }

    val quarters = choices != null && choices.quarters.isNotEmpty() &&
        (choices.years.isEmpty() || (onQuarters ?: startsOnQuarters(choices)))
    val rows = (if (quarters) choices?.quarters else choices?.years).orEmpty()
    val picked = (if (quarters) pickedQuarter else pickedYear)?.takeIf { label -> rows.any { it.period == label } }
        ?: rows.firstOrNull()?.period

    Column(modifier.fillMaxSize().padding(padding), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .researchWidth(data = false)
                .padding(horizontal = ThesisSpace.gutter)
                .padding(top = ThesisSpace.headerTop, bottom = ThesisSpace.xxl),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.l),
        ) {
            ScreenHeader(
                title = PeriodCopy.TITLE,
                eyebrow = (periods?.choices?.company ?: companyName)?.let { "$it · $ticker" } ?: ticker,
                deck = PeriodCopy.DECK,
            )
            when {
                choices != null -> {
                    if (choices.quartersUnread) {
                        InlineBanner(PeriodCopy.QUARTERS_UNREAD, actionLabel = KitCopy.TRY_AGAIN, onAction = onRetry)
                    } else if (choices.secUnavailable) {
                        InlineBanner(PeriodCopy.OLDER_LIST)
                    }
                    if (choices.years.isNotEmpty() && choices.quarters.isNotEmpty()) {
                        SegmentedControl(
                            options = listOf(PeriodCopy.YEAR, PeriodCopy.QUARTER),
                            selectedIndex = if (quarters) 1 else 0,
                            onSelect = { onQuarters = it == 1 },
                        )
                    }
                    PeriodRows(
                        rows = rows,
                        newest = choices.newest,
                        picked = picked,
                        owned = owned,
                        writing = writing,
                        onPick = { if (quarters) pickedQuarter = it else pickedYear = it },
                    )
                    if (choices.quarters.isEmpty() && !choices.quartersUnread) Note(PeriodCopy.ONLY_YEARS)
                    if (choices.years.isEmpty()) Note(PeriodCopy.ONLY_QUARTERS)
                }
                periods?.problem != null -> Problem(ticker, periods.problem, onRetry, onNewest = { onStart(null) })
                periods?.choices != null -> EmptyState(
                    PeriodCopy.EMPTY_TITLE,
                    how = PeriodCopy.emptyCause(periods.choices.company ?: companyName ?: ticker),
                )
                else -> ShimmerHost {
                    RowGroup { repeat(LOADING_ROWS) { row(LeadingRowDividerInset) { SkeletonRow() } } }
                }
            }
        }
        if (picked != null) {
            val action = pickAction(picked, choices?.newest, owned, writing)
            RunBar(
                label = when (action) {
                    is PickAction.Get -> PeriodCopy.get(action.period)
                    is PickAction.Open -> PeriodCopy.OPEN
                    is PickAction.Show -> PeriodCopy.SHOW_WRITING
                },
                onClick = {
                    when (action) {
                        is PickAction.Get -> onStart(action.period)
                        is PickAction.Open -> onOpen(action.reportId)
                        is PickAction.Show -> onStart(action.period)
                    }
                },
                commit = action is PickAction.Get,
            )
        }
    }
}

private const val LOADING_ROWS = 5

@Composable
private fun PeriodRows(
    rows: List<PeriodChoice>,
    newest: String?,
    picked: String?,
    owned: Map<String, String>,
    writing: DeepDiveKey?,
    onPick: (String) -> Unit,
) {
    RowGroup(Modifier.selectableGroup()) {
        rows.forEach { choice ->
            row(LeadingRowDividerInset) {
                PeriodRow(
                    title = PeriodCopy.name(choice.period),
                    caption = PeriodCopy.caption(choice),
                    newest = choice.period == newest,
                    mark = when (pickAction(choice.period, newest, owned, writing)) {
                        is PickAction.Get -> null
                        is PickAction.Open -> PeriodCopy.HAVE_IT
                        is PickAction.Show -> PeriodCopy.WRITING
                    },
                    selected = choice.period == picked,
                    onClick = { onPick(choice.period) },
                )
            }
        }
    }
}

/** One period to pick: the whole row is the target (Role.RadioButton). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PeriodRow(
    title: String,
    caption: String?,
    newest: Boolean,
    mark: String?,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val p = LocalThesisPalette.current
    val source = remember { MutableInteractionSource() }
    // In large text a mark at the end leaves the name and its months no room.
    val large = LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE
    Row(
        Modifier
            .fillMaxWidth()
            .selectable(selected, source, indication = null, role = Role.RadioButton, onClick = onClick)
            .thesisPress(source)
            .heightIn(min = ThesisSpace.rowMinComfortable)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.leadingGap),
    ) {
        Box(Modifier.width(ThesisSpace.leadingColumn), contentAlignment = Alignment.CenterStart) {
            ThesisRadio(selected = selected, onClick = null)
        }
        Column(Modifier.weight(1f)) {
            // The mark goes under the name when there is no room beside it, never apart into letters.
            FlowRow(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                Text(title, Modifier.alignByBaseline(), style = ThesisType.rowTitle, color = p.ink)
                if (newest) Text(PeriodCopy.NEWEST, Modifier.alignByBaseline(), style = ThesisType.label, color = p.accent)
            }
            if (caption != null) Text(caption, style = ThesisType.bodySmall, color = p.ink2)
            if (mark != null && large) Text(mark, style = ThesisType.label, color = p.ink2)
        }
        if (mark != null && !large) Text(mark, style = ThesisType.label, color = p.ink2)
    }
}

@Composable
private fun Note(text: String) {
    Text(text, style = ThesisType.bodySmall, color = LocalThesisPalette.current.ink2)
}

/** No list: what went wrong, and still a way to the newest Deep Dive, which needs no list but does need a connection. */
@Composable
private fun ColumnScope.Problem(ticker: String, problem: PeriodsProblem, onRetry: () -> Unit, onNewest: () -> Unit) {
    if (problem == PeriodsProblem.UnknownCompany) {
        EmptyState(PeriodCopy.UNKNOWN_TITLE, how = PeriodCopy.unknownCause(ticker))
        return
    }
    when (problem) {
        PeriodsProblem.Offline -> ErrorState(StateCopy.OFFLINE_TITLE, cause = StateCopy.OFFLINE_CAUSE, onRetry = onRetry)
        PeriodsProblem.SecUnavailable -> ErrorState(PeriodCopy.SEC_TITLE, cause = PeriodCopy.SEC_CAUSE, onRetry = onRetry)
        else -> ErrorState(PeriodCopy.FAILED_TITLE, onRetry = onRetry)
    }
    if (problem != PeriodsProblem.Offline) TertiaryButton(PeriodCopy.GET_NEWEST, onNewest, Modifier.align(Alignment.CenterHorizontally))
}
