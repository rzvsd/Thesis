package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.ScenarioShockView
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.SliderRange
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ValueSlider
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

/** The companies the run reads, and the way to change them. */
@Composable
internal fun StressCompanies(companies: List<String>, onChange: () -> Unit) {
    RowGroup {
        row {
            ActionRow(
                icon = ThesisIcons.Names,
                title = StressTuneCopy.COMPANIES,
                caption = StressTuneCopy.companiesLine(companies),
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
