package com.thesis.mobile.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.tnum

/**
 * A result that stays in sight while the page under it is changed: [label] and [value] on one line above the bottom
 * edge, with an optional [caption]. Shown ([visible]) once the result's own card has scrolled away, moving like
 * [RunBar]. TalkBack skips it, since the card says the same.
 */
@Composable
fun LiveBar(label: String, value: String, visible: Boolean, modifier: Modifier = Modifier, caption: String? = null) {
    val p = LocalThesisPalette.current
    val reduced = LocalReducedMotion.current
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = if (reduced) fadeIn(tween(0)) else slideInVertically(ThesisMotion.enter()) { it } + fadeIn(ThesisMotion.enter()),
        exit = if (reduced) fadeOut(tween(0)) else slideOutVertically(tween(ThesisMotion.Base, easing = ThesisMotion.EaseExit)) { it } +
            fadeOut(tween(ThesisMotion.Quick, easing = ThesisMotion.EaseExit)),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .barBackground(BarHairline.Top)
                .windowInsetsPadding(BottomBarInsets)
                .padding(horizontal = ThesisSpace.gutter, vertical = ThesisSpace.s)
                .clearAndSetSemantics { },
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                Text(label, Modifier.weight(1f).alignByBaseline(), style = ThesisType.rowTitle, color = p.ink2)
                Text(value, Modifier.alignByBaseline(), style = ThesisType.statValue.tnum(), color = p.ink)
            }
            if (caption != null) Text(caption, style = ThesisType.caption, color = p.ink2)
        }
    }
}
