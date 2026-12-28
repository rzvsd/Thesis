package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SliderRange
import com.thesis.mobile.ui.components.StatusBadge
import com.thesis.mobile.ui.components.TertiaryButton
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.components.ValueSlider
import com.thesis.mobile.ui.copy.MacroStressCopy
import com.thesis.mobile.ui.copy.MacroWeightCopy
import com.thesis.mobile.ui.copy.ResearchSetupCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.macroStressLabel
import com.thesis.mobile.ui.theme.macroStressTone
import java.math.BigDecimal
import java.math.RoundingMode

/** One input the person can weigh: its share of the score now, and its own pressure. */
@Immutable
internal data class MacroWeightRow(val id: String, val label: String, val weight: Double, val share: Double, val pressure: String?)

/**
 * The person's own mix of Market pressure. Every number has a share in the server's score (a part with two numbers splits
 * its fifth); the person's own score is the same average with each share times their weight, so with every weight at 1 the
 * two are equal. Worked out on the phone for each day of the history, since every day carries its inputs.
 */
internal object MacroWeights {
    val range = SliderRange(0.0, 3.0, 0.5)

    fun id(inputName: String): String = inputName.trim().uppercase()

    /** What a number counts in the server's own score; days kept without it count every number the same. */
    private fun share(s: SentimentSubScoreView): Double = s.weight.takeIf { it > 0 } ?: 1.0

    /** [snapshot] scored with [weights] and without the inputs at 0; null when no input that counts is known that day. */
    fun apply(snapshot: SentimentSnapshotView, weights: Map<String, Double>): SentimentSnapshotView? {
        if (weights.isEmpty()) return snapshot
        fun weight(name: String) = weights[id(name)] ?: 1.0
        fun counts(s: SentimentSubScoreView) = weight(s.inputName) * share(s)
        val counted = snapshot.subScores.filter { weight(it.inputName) > 0 }
        val rated = counted.filter { it.available && it.normalizedScore?.isFinite() == true }
        val total = rated.sumOf(::counts)
        if (total <= 0) return null
        val score = rated.sumOf { counts(it) * it.normalizedScore!! } / total
        return snapshot.copy(
            score = BigDecimal.valueOf(score).setScale(2, RoundingMode.HALF_UP).toDouble(),
            subScores = counted,
            missingInputs = snapshot.missingInputs.filter { weight(it.substringBefore(':')) > 0 },
            // The years before are scored without the person's weights, so they are nothing to compare with.
            past = null,
        )
    }

    /** The inputs of the newest day in the server's order. An input with no reading that day has no share. */
    fun rows(snapshot: SentimentSnapshotView, weights: Map<String, Double>): List<MacroWeightRow> {
        val rated = snapshot.subScores.filter { it.available && it.normalizedScore?.isFinite() == true }
        val total = rated.sumOf { (weights[id(it.inputName)] ?: 1.0) * share(it) }
        return rated.map { s ->
            val weight = weights[id(s.inputName)] ?: 1.0
            MacroWeightRow(
                id = id(s.inputName),
                label = MacroStressCopy.inputLabel(s.inputName),
                weight = weight,
                share = if (total > 0) weight * share(s) / total * 100 else 0.0,
                pressure = MacroStressModels.pressureWord(s.normalizedScore),
            )
        }
    }

    /** Whether [row] is the only input still counting, so it cannot go to 0. */
    fun isLast(row: MacroWeightRow, rows: List<MacroWeightRow>): Boolean =
        row.weight > 0 && rows.none { it.id != row.id && it.weight > 0 }
}

/** Under the score: the "Customize" button, and once it is the person's own mix, that it is, with the usual score. */
@Composable
internal fun MacroWeightEntry(custom: Boolean, officialScore: Double?, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        if (custom && officialScore != null) {
            Text(MacroWeightCopy.yoursLine(Fmt.score(officialScore)), style = ThesisType.bodySmall, color = p.ink2)
        }
        SecondaryButton(ResearchSetupCopy.CUSTOMIZE, onClick = onOpen, leadingIcon = ThesisIcons.Small.Customize)
    }
}

/** The sheet that weighs each input. The score on top follows every move, as does the page behind it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MacroWeightSheet(
    /** The newest day as the server scored it. */
    official: SentimentSnapshotView,
    weights: Map<String, Double>,
    onWeight: (id: String, weight: Double) -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    val p = LocalThesisPalette.current
    val rows = MacroWeights.rows(official, weights)
    val score = MacroWeights.apply(official, weights)?.score ?: official.score
    ThesisSheet(onDismissRequest = onDismiss, title = MacroWeightCopy.TITLE) {
        Text(MacroWeightCopy.HOW, style = ThesisType.bodySmall, color = p.ink2)
        Spacer(Modifier.height(ThesisSpace.m))
        Row(
            Modifier.fillMaxWidth().semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
            horizontalArrangement = Arrangement.spacedBy(ThesisSpace.m),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(MacroWeightCopy.scoreLine(Fmt.score(score)), Modifier.weight(1f), style = ThesisType.subhead, color = p.ink)
            StatusBadge(macroStressLabel(score), macroStressTone(score))
        }
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(ThesisSpace.s),
        ) {
            Spacer(Modifier.height(ThesisSpace.xs))
            rows.forEach { row ->
                val last = MacroWeights.isLast(row, rows)
                ValueSlider(
                    label = row.label,
                    value = row.weight,
                    valueText = MacroWeightCopy.times(row.weight),
                    range = MacroWeights.range,
                    onValueChange = { next -> if (next > 0 || !last) onWeight(row.id, next) },
                    helper = when {
                        last -> MacroWeightCopy.KEEP_ONE
                        row.weight == 0.0 -> MacroWeightCopy.LEFT_OUT
                        else -> MacroWeightCopy.share(row.share, row.pressure)
                    },
                    usual = 1.0,
                )
            }
        }
        Spacer(Modifier.height(ThesisSpace.m))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s), verticalAlignment = Alignment.CenterVertically) {
            TertiaryButton(MacroWeightCopy.RESET, onClick = onReset, enabled = weights.isNotEmpty())
            PrimaryButton(MacroWeightCopy.DONE, onClick = onDismiss, modifier = Modifier.weight(1f))
        }
    }
}
