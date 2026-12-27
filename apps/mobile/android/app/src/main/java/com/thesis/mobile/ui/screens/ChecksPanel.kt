package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.CheckBasis
import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CompanyCheckView
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.DataRow
import com.thesis.mobile.ui.components.DockDetent
import com.thesis.mobile.ui.components.DockPanel
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.NumberField
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.platform.ThesisBackHandler
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import kotlinx.coroutines.launch

/** Opens the panel at once (renders and tests). [metric] null: the list to choose from. */
internal data class ChecksSeed(
    val change: CompanyCheckView? = null,
    val metric: CheckMetric? = change?.metric,
    val typed: String? = null,
    val error: String? = null,
)

/** What the panel shows and what was typed. Saved, so a rotation or a call does not lose it. */
@Stable
internal class ChecksPanelState(
    open: MutableState<Boolean>,
    id: MutableState<String?>,
    metric: MutableState<CheckMetric?>,
    direction: MutableState<CheckDirection>,
    typed: MutableState<String?>,
    error: MutableState<String?>,
    sent: MutableState<Double?>,
) {
    var open by open
        private set
    /** The check being changed; null while adding one. */
    var id by id
        private set
    var metric by metric
        private set
    var direction by direction
    /** The limit as typed; null while it still follows the suggestion. */
    var typed by typed
    var error by error
    /** The limit of a line on its way to the server, so a panel made new by a rotation knows it when it arrives. */
    var sent by sent

    fun add() {
        id = null
        pick(null)
        open = true
    }

    fun change(check: CompanyCheckView) {
        id = check.id
        pick(check.metric, check.direction)
        open = true
    }

    fun close() { open = false }

    fun pick(metric: CheckMetric?, direction: CheckDirection = CheckDirection.Above) {
        this.metric = metric
        this.direction = direction
        typed = null
        error = null
        sent = null
    }
}

@Composable
internal fun rememberChecksPanelState(seed: ChecksSeed? = null): ChecksPanelState {
    val open = rememberSaveable { mutableStateOf(seed != null) }
    val id = rememberSaveable { mutableStateOf(seed?.change?.id) }
    val metric = rememberSaveable { mutableStateOf(seed?.metric) }
    val direction = rememberSaveable { mutableStateOf(seed?.change?.direction ?: CheckDirection.Above) }
    val typed = rememberSaveable { mutableStateOf(seed?.typed) }
    val error = rememberSaveable { mutableStateOf(seed?.error) }
    val sent = rememberSaveable { mutableStateOf<Double?>(null) }
    return remember { ChecksPanelState(open, id, metric, direction, typed, error, sent) }
}

/**
 * Adding or changing a check, in a panel over the page (a sheet window would fight with the keyboard, see DockPanel):
 * first which number, then above or below and the line. A save that fails keeps everything as it was typed.
 */
@Composable
internal fun ChecksPanel(
    state: ChecksPanelState,
    checks: CompanyChecksView,
    onSave: suspend (CheckChange) -> String?,
    onSaved: (String) -> Unit,
) {
    var detent by rememberSaveable { mutableStateOf(DockDetent.Full) }
    var saving by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val changing = state.id?.let { id -> checks.checks.firstOrNull { it.id == id } }
    // Saved while the phone was rotated: the call that would have closed the panel went with the old page.
    val arrived = !saving && checks.checks.any { it.metric == state.metric && it.direction == state.direction && it.limit == state.sent }
    LaunchedEffect(state.open, arrived) {
        if (state.open && arrived) {
            state.close()
            onSaved(ChecksCopy.SAVED)
        }
    }
    LaunchedEffect(state.open, changing) {
        // The check being changed is gone (removed on another phone): nothing is left to change.
        if (state.open && state.id != null && changing == null && !saving) state.close()
        if (state.open) detent = DockDetent.Full
    }
    val send: (CheckChange, String) -> Unit = { change, done ->
        if (!saving) {
            saving = true
            state.error = null
            state.sent = (change as? CheckChange.Put)?.draft?.limit
            scope.launch {
                val failure = try { onSave(change) } finally { saving = false }
                state.sent = null
                state.error = failure
                if (failure == null) {
                    state.close()
                    onSaved(done)
                }
            }
        }
    }
    val metric = state.metric
    val limit = metric?.let { rememberLimit(state, checks, it, changing) }
    val save = {
        if (metric != null && limit?.value != null && limit.canSave) {
            send(CheckChange.Put(CheckDraft(changing?.id, metric.key, state.direction.key, limit.value)), ChecksCopy.SAVED)
        }
    }
    DockPanel(
        visible = state.open,
        onDismiss = { if (!saving) state.close() },
        detent = detent,
        onDetentChange = { detent = it },
        title = metric?.let(ChecksCopy::metric) ?: ChecksCopy.PICK,
        verticalArrangement = Arrangement.spacedBy(ThesisSpace.m),
        // Under the part that scrolls, so the keyboard never covers it.
        footer = limit?.let {
            {
                Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    // Why it did not save, or cannot: beside the button, as in large text the form reaches out of sight.
                    state.error?.let { error -> InlineBanner(error, tone = BannerTone.Error) }
                    val large = LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE
                    if (large && it.problem != null) {
                        Text(it.problem, style = ThesisType.caption, color = LocalThesisPalette.current.neg)
                    }
                    PrimaryButton(
                        text = if (state.error == null) ChecksCopy.SAVE else CompanyCopy.TRY_AGAIN,
                        onClick = save,
                        modifier = Modifier.fillMaxWidth(),
                        enabled = it.canSave,
                        loading = saving,
                    )
                }
            }
        },
    ) {
        if (metric == null || limit == null) {
            MetricList(checks) { picked, direction -> state.pick(picked, direction) }
        } else {
            // Back goes to the list first, as the button at the end does.
            ThesisBackHandler(enabled = state.open && changing == null && !saving) { state.pick(null) }
            LimitForm(state, checks, metric, limit, changing, saving, save) { send(CheckChange.Remove(it.id), ChecksCopy.REMOVED) }
        }
    }
}

/** Every number there is, with today's value. One that cannot be chosen says why. */
@Composable
private fun MetricList(checks: CompanyChecksView, onPick: (CheckMetric, CheckDirection) -> Unit) {
    RowGroup {
        CheckMetric.entries.forEach { metric ->
            val reading = checks.readings[metric]
            val free = CheckDirection.entries.firstOrNull { !checks.has(metric, it, except = null) }
            row {
                if (reading != null && free != null) {
                    DataRow(
                        label = ChecksCopy.metric(metric),
                        value = ChecksCopy.value(metric, reading.value, checks.currency),
                        sub = ChecksCopy.explain(metric, reading.basis),
                        onClick = { onPick(metric, free) },
                    )
                } else {
                    ClosedMetric(metric, reading?.basis, if (reading == null) "${Words.NOT_REPORTED}. ${ChecksCopy.missing(metric)}" else ChecksCopy.TAKEN)
                }
            }
        }
    }
}

/** A number that cannot be chosen. The reason takes the full width, so it stays readable in large text. */
@Composable
private fun ClosedMetric(metric: CheckMetric, basis: CheckBasis?, reason: String) {
    val p = LocalThesisPalette.current
    Column(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
            .padding(horizontal = ThesisSpace.l, vertical = ThesisSpace.rowPaddingV),
    ) {
        Text(ChecksCopy.metric(metric), style = ThesisType.body, color = p.ink2)
        Text(ChecksCopy.explain(metric, basis), style = ThesisType.bodySmall, color = p.ink2)
        Text(reason, style = ThesisType.bodySmall, color = p.ink)
    }
}

/** What the field says now: the text, the line it means, and why it cannot be saved. */
private class Limit(val typed: String, val unit: CheckUnit, val value: Double?, val problem: String?) {
    val canSave: Boolean get() = value != null && problem == null
}

@Composable
private fun rememberLimit(state: ChecksPanelState, checks: CompanyChecksView, metric: CheckMetric, changing: CompanyCheckView?): Limit {
    val now = checks.readings[metric]
    // Kept while the panel is open: a typed 60 must not turn from millions into billions when a new number arrives.
    val unit = rememberSaveable(metric, changing?.id) { CheckLimits.unit(metric, now?.value, changing?.limit) }
    // The line follows above or below until the person types one.
    val stored = changing?.limit?.takeIf { state.direction == changing.direction }
    val start = stored ?: now?.let { CheckLimits.suggest(it.value, state.direction, metric) }
    val shown = CheckLimits.show(start, unit)
    val typed = state.typed ?: shown
    val untouched = start != null && CheckLimits.isUntouched(typed, shown)
    val limit = when {
        !untouched -> CheckLimits.read(typed, metric, unit)
        CheckLimits.isMinus(typed) == CheckLimits.isMinus(shown) -> start
        else -> start?.unaryMinus()
    }
    val unclear = if (untouched) null else CheckLimits.unclear(typed, metric)
    val problem = when {
        checks.has(metric, state.direction, except = changing?.id) -> ChecksCopy.duplicate(metric, state.direction)
        typed.isBlank() -> null
        unclear != null -> ChecksCopy.unclear(unclear.first, unclear.second)
        limit == null -> ChecksCopy.NOT_A_NUMBER
        !CheckLimits.inRange(limit, metric) -> ChecksCopy.outOfRange(ChecksCopy.limit(metric, CheckLimits.max(metric), checks.currency))
        else -> null
    }
    return Limit(typed, unit, limit, problem)
}

@Composable
private fun LimitForm(
    state: ChecksPanelState,
    checks: CompanyChecksView,
    metric: CheckMetric,
    limit: Limit,
    changing: CompanyCheckView?,
    saving: Boolean,
    onSave: () -> Unit,
    onRemove: (CompanyCheckView) -> Unit,
) {
    val p = LocalThesisPalette.current
    val currency = checks.currency
    val now = checks.readings[metric]
    Text(ChecksCopy.explain(metric, now?.basis), style = ThesisType.bodySmall, color = p.ink2)
    Text(
        now?.let { ChecksCopy.now(readingText(metric, it, currency, limit.value)) } ?: ChecksCopy.missing(metric),
        style = ThesisType.body,
        color = p.ink,
    )
    if (checks.behind) Text(ChecksCopy.BEHIND, style = ThesisType.caption, color = p.ink2)
    SegmentedControl(
        options = CheckDirection.entries.map(ChecksCopy::direction),
        selectedIndex = state.direction.ordinal,
        onSelect = { if (!saving) state.direction = CheckDirection.entries[it] },
    )
    NumberField(
        value = limit.typed,
        onValueChange = { if (!saving) state.typed = it },
        label = ChecksCopy.LIMIT,
        unit = if (metric.isMoney) ChecksCopy.unit(currency, billions = limit.unit == CheckUnit.Billions) else "%",
        error = limit.problem,
        keyboardActions = KeyboardActions(onDone = { onSave() }),
    )
    if (limit.value != null && limit.canSave) {
        val broken = now != null && !CheckLimits.holds(now.value, state.direction, limit.value)
        Text(
            if (broken) ChecksCopy.BROKEN_NOW else ChecksCopy.tells(state.direction, ChecksCopy.limit(metric, limit.value, currency)),
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = ThesisType.bodySmall,
            color = p.ink2,
        )
    }
    // Many number keyboards have no minus key.
    val minus = CheckLimits.isMinus(limit.typed)
    TextAction(if (minus) ChecksCopy.MINUS_OFF else ChecksCopy.MINUS_ON, { state.typed = CheckLimits.flip(limit.typed) }, enabled = !saving)
    if (!checks.alerts) Callout(ChecksCopy.ALERTS_OFF)
    if (changing == null) {
        TextAction(ChecksCopy.OTHER_METRIC, { state.pick(null) }, enabled = !saving)
    } else {
        TextAction(ChecksCopy.REMOVE, { onRemove(changing) }, enabled = !saving)
    }
}

/** Whether another check than [except] already tests [metric] in this direction. */
private fun CompanyChecksView.has(metric: CheckMetric, direction: CheckDirection, except: String?): Boolean =
    checks.any { it.metric == metric && it.direction == direction && it.id != except }
