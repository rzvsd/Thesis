package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.ScenarioShockView
import com.thesis.mobile.model.ScenarioStressRunView
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SliderRange
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ValueSlider
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.StressTuneCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

private const val VALUE_MARK = "{value}"

/** "Dollar rises 15%" from the server's "Dollar rises {value}%". */
private fun String.withValue(value: Double): String = replace(VALUE_MARK, Fmt.number(value, if (value % 1.0 == 0.0) 0 else 1))

internal fun ScenarioShockView.text(value: Double): String = label.withValue(value)

/** The size to run [template] with: the person's own when it is inside the limits, else the usual one. */
internal fun shockSize(template: ScenarioStressTemplateView, shocks: Map<String, Double>): Double? {
    val shock = template.shock ?: return null
    return shocks[template.scenarioId]?.takeIf { it in shock.min..shock.max } ?: shock.default
}

/** The scenario's title at the size it will run with; a title without a number in it stays as it is. */
internal fun shockTitle(template: ScenarioStressTemplateView, shocks: Map<String, Double>): String {
    val size = shockSize(template, shocks) ?: return template.title
    return template.shock?.title?.withValue(size) ?: template.title
}

/**
 * The companies [run] was made for: the ones it was started with, else (a run from before that was kept, or one
 * opened from an alert) the ones in its result when it lists every company it read. Null when that is not known.
 */
internal fun testedCompanies(run: ScenarioStressRunView): List<String>? =
    run.setup?.companies?.takeIf { it.isNotEmpty() }
        ?: run.impacts.map { it.ticker.trim().uppercase() }.distinct().takeIf { it.isNotEmpty() && it.size == run.run.totalNames }

internal fun sameCompanies(a: List<String>, b: List<String>): Boolean =
    a.map { it.trim().uppercase() }.toSet() == b.map { it.trim().uppercase() }.toSet()

/**
 * Whether [run] may show on a page set to [companies]. A page about one company never shows a result of others: it
 * would read as if it were this company's. The run the page was opened on ([openedRunId]) always shows.
 */
internal fun runBelongs(run: ScenarioStressRunView, companies: List<String>, openedRunId: String?): Boolean =
    companies.size != 1 || run.run.scenarioRunId == openedRunId || testedCompanies(run)?.let { sameCompanies(it, companies) } == true

/** "Compare companies", at the end of a page about one or more companies. */
@Composable
internal fun CompareTheseRow(onClick: () -> Unit) {
    RowGroup {
        row {
            ActionRow(
                icon = ThesisIcons.Compare,
                title = ResearchCopy.COMPARE_THESE,
                caption = ResearchCopy.COMPARE_THESE_CAPTION,
                onClick = onClick,
            )
        }
    }
}

/** The companies the run reads, and the way to change them. */
@Composable
internal fun StressCompanies(companies: List<String>, onChange: () -> Unit) {
    RowGroup {
        row {
            ActionRow(
                icon = ThesisIcons.Names,
                title = StressTuneCopy.COMPANIES,
                caption = StressTuneCopy.companiesCaption(companies),
                onClick = onChange,
            )
        }
    }
}

/** The size of the picked scenario's shock, under its card. */
@Composable
internal fun StressShock(shock: ScenarioShockView, size: Double, onSize: (Double) -> Unit, enabled: Boolean = true) {
    val p = LocalThesisPalette.current
    ThesisCard {
        Column(Modifier.fillMaxWidth()) {
            ValueSlider(
                label = shock.question,
                value = size,
                valueText = shock.text(size),
                range = SliderRange(shock.min, shock.max, shock.step),
                onValueChange = onSize,
                usual = shock.default,
                enabled = enabled,
            )
            Spacer(Modifier.height(ThesisSpace.xs))
            Text(shock.note, style = ThesisType.caption, color = p.ink2)
            if (size != shock.default) {
                TextAction(StressTuneCopy.RESET, onClick = { onSize(shock.default) }, enabled = enabled)
            }
        }
    }
}
