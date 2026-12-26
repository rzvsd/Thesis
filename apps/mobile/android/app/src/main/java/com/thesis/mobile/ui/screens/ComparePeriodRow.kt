package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.CompareChoice
import com.thesis.mobile.model.ComparePeriods
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * A ticked company on the page that sets up Compare: its [row] with the picked period at the end ("2025", "2025 +1"). A tap
 * on that period opens all the company's periods as chips, of which several can be on. [periods] is null until they load.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ComparePeriodRow(
    ticker: String,
    company: String,
    choice: CompareChoice,
    periods: ComparePeriods?,
    max: Int,
    open: Boolean,
    onOpen: () -> Unit,
    onChoice: (CompareChoice) -> Unit,
    onRetry: () -> Unit,
    row: @Composable (Modifier) -> Unit,
) {
    val p = LocalThesisPalette.current
    val quarterly = choice.quarterly
    val offered = periods?.of(quarterly).orEmpty()
    val newest = offered.firstOrNull()
    val picked = choice.of(ticker).map { pick -> (pick.period ?: newest)?.let(PeriodCopy::name) ?: ResearchSetupCopy.NEWEST }
    val none = periods != null && !periods.isMissing(quarterly) && offered.isEmpty()
    Column(Modifier.fillMaxWidth()) {
        val large = LocalDensity.current.fontScale >= LARGE_FONT_SCALE
        val chip: @Composable (Modifier) -> Unit = { place ->
            val spoken = ResearchSetupCopy.periodsSpoken(company, picked, quarterly)
            ThesisChip(
                label = ResearchSetupCopy.periods(picked.first(), picked.size - 1),
                selected = false,
                onClick = onOpen,
                role = Role.Button,
                modifier = place.semantics { contentDescription = spoken },
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            row(Modifier.weight(1f))
            if (!none && !large) chip(Modifier.padding(end = ThesisSpace.l))
        }
        // At a large font size the name needs the whole width.
        if (!none && large) chip(Modifier.padding(start = CheckRowTextInset, bottom = ThesisSpace.s))
        val inset = Modifier.padding(start = CheckRowTextInset, end = ThesisSpace.l, bottom = ThesisSpace.s)
        when {
            none -> Text(ResearchSetupCopy.noPeriods(quarterly), inset, style = ThesisType.bodySmall, color = p.warn)
            !open -> Unit
            periods == null -> Text(ResearchSetupCopy.periodsLoading(quarterly), inset, style = ThesisType.bodySmall, color = p.ink2)
            periods.isMissing(quarterly) -> Row(inset, verticalAlignment = Alignment.CenterVertically) {
                val why = if (periods.failed) ResearchSetupCopy.periodsFailed(quarterly) else ResearchSetupCopy.QUARTERS_UNREAD
                Text(why, Modifier.weight(1f), style = ThesisType.bodySmall, color = p.ink2)
                TextAction(KitCopy.TRY_AGAIN, onClick = onRetry)
            }
            else -> FlowRow(inset, horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                offered.forEach { period ->
                    val on = choice.has(ticker, period, newest)
                    ThesisChip(
                        label = PeriodCopy.name(period),
                        selected = on,
                        onClick = { onChoice(choice.toggle(ticker, period, newest, max)) },
                        enabled = on || choice.picks.size < max,
                        role = Role.Checkbox,
                    )
                }
            }
        }
    }
}

/** Where the text of a check row starts. */
private val CheckRowTextInset = ThesisSpace.l + ThesisSpace.leadingColumn + ThesisSpace.leadingGap
