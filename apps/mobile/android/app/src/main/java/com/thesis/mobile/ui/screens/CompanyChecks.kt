package com.thesis.mobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckReading
import com.thesis.mobile.model.CheckStatus
import com.thesis.mobile.model.CompanyCheckView
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.StatusBadge
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.motion.thesisPress
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.tnum

/*
 * "Your checks" on the company page, right under the person's own reason: up to five numbers with a line, which the
 * server tests against every new result. Adding and changing one is in ChecksPanel.kt.
 */

/** Nothing shows for a company the server keeps no checks for (it does not know it). */
internal fun showsChecks(checks: CompanyChecksView?, load: CompanyLoad): Boolean = checks != null || load != CompanyLoad.Idle

@Composable
internal fun CompanyChecks(
    checks: CompanyChecksView?,
    load: CompanyLoad,
    onAdd: () -> Unit,
    onChange: (CompanyCheckView) -> Unit,
    onRetry: () -> Unit,
) {
    val p = LocalThesisPalette.current
    when {
        checks == null && load == CompanyLoad.Failed -> ThesisCard(title = ChecksCopy.TITLE) {
            Callout(ChecksCopy.NOT_LOADED)
            TextAction(CompanyCopy.TRY_AGAIN, onRetry)
        }
        checks == null -> SkeletonCard()
        checks.checks.isEmpty() -> ThesisCard(title = ChecksCopy.TITLE) {
            Text(ChecksCopy.EMPTY, style = ThesisType.bodySmall, color = p.ink2)
            if (!checks.alerts) Callout(ChecksCopy.ALERTS_OFF)
            SecondaryButton(ChecksCopy.ADD, onAdd)
        }
        else -> Column {
            SectionHeader(
                kicker = ChecksCopy.TITLE,
                headline = ChecksCopy.headline(
                    holds = checks.checks.count { it.status == CheckStatus.Holds },
                    broken = checks.checks.count { it.status == CheckStatus.Broken },
                    total = checks.checks.size,
                    newlyBroken = checks.checks.any { it.isNewlyBroken },
                ),
            )
            Spacer(Modifier.height(ThesisSpace.l))
            RowGroup {
                checks.checks.forEach { check -> row { CheckRow(check, checks.currency, onChange = { onChange(check) }) } }
            }
            Spacer(Modifier.height(ThesisSpace.m))
            if (checks.behind) {
                Text(ChecksCopy.BEHIND, style = ThesisType.caption, color = p.ink2)
                Spacer(Modifier.height(ThesisSpace.m))
            }
            if (load == CompanyLoad.Failed) {
                Text(ChecksCopy.OLDER, style = ThesisType.caption, color = p.ink2)
                TextAction(CompanyCopy.TRY_AGAIN, onRetry)
            }
            if (!checks.alerts) {
                Callout(ChecksCopy.ALERTS_OFF)
                Spacer(Modifier.height(ThesisSpace.m))
            }
            if (checks.isFull) {
                Text(ChecksCopy.full(checks.maxChecks), style = ThesisType.caption, color = p.ink2)
            } else {
                SecondaryButton(ChecksCopy.ADD, onAdd)
            }
        }
    }
}

/** The line in words, its state, and the newest number. TalkBack reads it as one sentence. */
@Composable
private fun CheckRow(check: CompanyCheckView, currency: String, onChange: () -> Unit) {
    val p = LocalThesisPalette.current
    val touch = remember { MutableInteractionSource() }
    val line = ChecksCopy.line(check.metric, check.direction, check.limit, currency)
    val status = ChecksCopy.status(check.status, check.isNewlyBroken)
    val reading = check.reading?.let { rowReading(check, it, currency) } ?: ChecksCopy.missing(check.metric)
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(touch, indication = null, onClick = onChange)
            .clearAndSetSemantics {
                contentDescription = "$line: ${status.lowercase()}. $reading"
                role = Role.Button
                onClick(ChecksCopy.CHANGE) { onChange(); true }
            }
            .thesisPress(touch)
            .heightIn(min = ThesisSpace.rowMinComfortableTwoLine)
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.rowPaddingV),
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.xs),
    ) {
        Text(line, style = ThesisType.body, color = p.ink)
        Text(reading, style = ThesisType.bodySmall.tnum(), color = p.ink2)
        StatusBadge(status, checkTone(check.status))
    }
}

private fun checkTone(status: CheckStatus): Tone = when (status) {
    CheckStatus.Holds -> Tone.Favourable
    CheckStatus.Broken -> Tone.Unfavourable
    CheckStatus.NotReported -> Tone.Unknown
}

/** "49.8% in the quarter to 30 Sep 2026, 46.3% the quarter before". */
private fun rowReading(check: CompanyCheckView, reading: CheckReading, currency: String): String = listOfNotNull(
    readingText(check.metric, reading, currency, check.limit),
    check.previous?.let { ChecksCopy.before(ChecksCopy.value(check.metric, it.value, currency, check.limit), it.basis) },
).joinToString(", ")

/**
 * "49.8% in the quarter to 30 Sep 2026". The year always shows: a check is read again a long time later. [limit]: the
 * line it stands next to.
 */
internal fun readingText(metric: CheckMetric, reading: CheckReading, currency: String, limit: Double? = null): String =
    ChecksCopy.reading(
        value = ChecksCopy.value(metric, reading.value, currency, limit),
        basis = reading.basis,
        end = parseDay(reading.periodEnd)?.let { Fmt.dateWithYear(it) },
    )
