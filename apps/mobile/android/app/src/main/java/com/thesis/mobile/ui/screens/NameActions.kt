package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.Kicker
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.ThesisSpace

private class DoMore(val icon: ImageVector, val title: String, val how: String, val onClick: () -> Unit)

/**
 * "Do more with Apple": what else the app can do with this company, one row each with a plain line on what it does. The
 * Deep Dive row opens the stored one, with a row under it for one on another year or quarter, or gets one when there is
 * none; its card comes only after the long sections. A null callback leaves its row out.
 */
@Composable
internal fun DoMoreSection(
    company: String,
    action: NameReportAction,
    onCompare: (() -> Unit)?,
    onStressTest: (() -> Unit)?,
    onWorth: (() -> Unit)?,
    onAutopsy: (() -> Unit)?,
    onOpenReport: (String) -> Unit,
    onBuildReport: () -> Unit,
) {
    val deepDive = when (action) {
        is NameReportAction.Open ->
            DoMore(ThesisIcons.DeepDive, Words.OPEN_DEEP_DIVE, CompanyCopy.DO_OPEN_DEEP_DIVE_HOW) { onOpenReport(action.reportId) }
        NameReportAction.Build ->
            DoMore(ThesisIcons.DeepDive, Words.GET_DEEP_DIVE, CompanyCopy.DO_GET_DEEP_DIVE_HOW, onBuildReport)
    }
    val rows = listOfNotNull(
        deepDive,
        DoMore(ThesisIcons.DeepDive, PeriodCopy.ANOTHER, PeriodCopy.ANOTHER_HOW, onBuildReport)
            .takeIf { action is NameReportAction.Open },
        onCompare?.let { DoMore(ThesisIcons.Compare, CompanyCopy.DO_COMPARE, CompanyCopy.DO_COMPARE_HOW, it) },
        onStressTest?.let { DoMore(ThesisIcons.ScenarioStress, Words.STRESS_TEST, CompanyCopy.DO_STRESS_HOW, it) },
        onWorth?.let { DoMore(ThesisIcons.Dcf, Words.WORTH, CompanyCopy.DO_WORTH_HOW, it) },
        onAutopsy?.let { DoMore(ThesisIcons.History, AutopsyCopy.TITLE, AutopsyCopy.DO_HOW, it) },
    )
    Kicker(CompanyCopy.doMoreWith(company), Modifier.semantics { heading() })
    Spacer(Modifier.height(ThesisSpace.m))
    RowGroup {
        rows.forEach { r ->
            row(dividerInset = LeadingRowDividerInset) { ActionRow(icon = r.icon, title = r.title, caption = r.how, onClick = r.onClick) }
        }
    }
}
