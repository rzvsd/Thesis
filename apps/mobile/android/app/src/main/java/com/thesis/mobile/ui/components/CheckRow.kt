package com.thesis.mobile.ui.components

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** Divider inset for a [RowGroup] of [CheckRow]s: the text edge after the checkbox. */
val CheckRowDividerInset = LeadingRowDividerInset

/** A row to tick, for a [RowGroup]: the whole row is the target (Role.Checkbox). A ticked row can always be unticked. */
@Composable
fun CheckRow(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    caption: String? = null,
    enabled: Boolean = true,
) {
    val p = LocalThesisPalette.current
    val source = remember { MutableInteractionSource() }
    val on = enabled || checked
    Row(
        modifier
            .fillMaxWidth()
            .toggleable(
                value = checked,
                interactionSource = source,
                indication = null,
                enabled = on,
                role = Role.Checkbox,
                onValueChange = onCheckedChange,
            )
            .thesisPress(source, enabled = on)
            .heightIn(min = ThesisSpace.rowMinComfortable)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.s),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(ThesisSpace.leadingGap),
    ) {
        Box(Modifier.width(ThesisSpace.leadingColumn), contentAlignment = Alignment.CenterStart) {
            ThesisCheckbox(checked = checked, onCheckedChange = null, enabled = on)
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = ThesisType.rowTitle, color = if (on) p.ink else p.muted)
            if (caption != null) Text(caption, style = ThesisType.bodySmall, color = if (on) p.ink2 else p.muted)
        }
    }
}
