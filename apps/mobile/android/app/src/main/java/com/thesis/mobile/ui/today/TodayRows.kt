package com.thesis.mobile.ui.today

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.ui.components.StatusSquare
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.tnum

/*
 * Rows the Today screens share and the kit does not have: a category count row (category square, name, count). Built like the kit's
 * ActionRow: one tap target of at least 64 dp, the press tint, one merged TalkBack node with a button role.
 */

/**
 * An alert category with its count this week: the category square, the name and the count (tabular). Without
 * [onClick] the row is plain text (no button role, no press tint).
 */
@Composable
internal fun CategoryCountRow(
    color: Color,
    label: String,
    count: Int,
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val p = LocalThesisPalette.current
    val source = remember { MutableInteractionSource() }
    Row(
        modifier
            .fillMaxWidth()
            .then(
                if (onClick != null) {
                    Modifier
                        .clickable(source, indication = null, role = Role.Button, onClick = onClick)
                        .semantics(mergeDescendants = true) { }
                        .thesisPress(source)
                } else {
                    Modifier.semantics(mergeDescendants = true) { }
                },
            )
            .heightIn(min = ThesisSpace.rowMinComfortable)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.rowPaddingV),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(ThesisSpace.leadingColumn), contentAlignment = Alignment.CenterStart) { StatusSquare(color) }
        Spacer(Modifier.width(ThesisSpace.leadingGap))
        Text(label, style = ThesisType.rowTitle, color = p.ink, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(ThesisSpace.m))
        Text(Fmt.number(count.toLong()), style = ThesisType.body.tnum(), color = p.ink)
    }
}

/** A row that opens nothing (a headline without a link): the title over a caption, the row group's padding. */
@Composable
internal fun PlainRow(title: String, caption: String?, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    Column(
        modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) { }
            .heightIn(min = if (caption != null) ThesisSpace.rowMinComfortableTwoLine else ThesisSpace.rowMinComfortable)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.rowPaddingV),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(title, style = ThesisType.rowTitle, color = p.ink)
        if (caption != null) Text(caption, style = ThesisType.bodySmall, color = p.ink2)
    }
}
