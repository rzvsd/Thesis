package com.thesis.mobile.ui.screens

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ThesisRadio
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/**
 * The sort control over the compare table: the number the companies are ordered by ([metric]; null is the order they
 * were picked in), which opens the list of [options], and, once there is one, the direction, which a tap turns around.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
internal fun CompareSortBar(
    metric: NameMetric?,
    highFirst: Boolean,
    options: List<NameMetric>,
    onSort: (NameMetric?) -> Unit,
    onFlip: () -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        ThesisChip(
            label = ResearchCopy.sortBy(sortLabel(metric)),
            selected = false,
            onClick = { open = true },
            leadingIcon = ThesisIcons.Small.Sort,
            role = Role.Button,
        )
        if (metric != null) {
            ThesisChip(
                label = if (highFirst) ResearchCopy.SORT_HIGH_FIRST else ResearchCopy.SORT_LOW_FIRST,
                selected = false,
                onClick = onFlip,
                role = Role.Button,
                modifier = Modifier.semantics { onClick(label = ResearchCopy.sortFlip(highFirst), action = null) },
            )
        }
    }
    if (open) {
        ThesisSheet(onDismissRequest = { open = false }, title = ResearchCopy.SORT_TITLE) {
            Column(Modifier.selectableGroup().verticalScroll(rememberScrollState())) {
                (listOf<NameMetric?>(null) + options).forEach { option ->
                    RadioRow(sortLabel(option), selected = option == metric) {
                        onSort(option)
                        open = false
                    }
                }
            }
        }
    }
}

private fun sortLabel(metric: NameMetric?): String = metric?.let(::metricLabel) ?: ResearchCopy.SORT_YOUR_ORDER

/** One choice of a sheet that picks one: its radio, [label] and, when the label needs it, what it means. */
@Composable
internal fun RadioRow(label: String, selected: Boolean, caption: String? = null, onClick: () -> Unit) {
    val p = LocalThesisPalette.current
    val source = remember { MutableInteractionSource() }
    Row(
        Modifier
            .fillMaxWidth()
            .selectable(selected = selected, interactionSource = source, indication = null, role = Role.RadioButton, onClick = onClick)
            .thesisPress(source)
            .heightIn(min = ThesisSpace.touchMin)
            .padding(vertical = ThesisSpace.s),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.l),
    ) {
        ThesisRadio(selected = selected, onClick = null)
        Column(Modifier.weight(1f)) {
            Text(label, style = ThesisType.body, color = p.ink)
            if (caption != null) Text(caption, style = ThesisType.caption, color = p.ink2)
        }
    }
}
