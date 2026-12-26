package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.ui.charts.kit.ChartCard
import com.thesis.mobile.ui.charts.kit.ChartSeries
import com.thesis.mobile.ui.charts.kit.LineChart
import com.thesis.mobile.ui.charts.kit.LineChartData
import com.thesis.mobile.ui.charts.kit.SmallMultiple
import com.thesis.mobile.ui.charts.kit.SmallMultiples
import com.thesis.mobile.ui.charts.kit.legendFor
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ThesisSheet
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.PeriodKind
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/*
 * The chart of Compare companies: one number the person picks, by fiscal year. The model is pure and unit-tested
 * (CompareModelTest).
 */

/** How a number can be drawn: every line from 100, each company's amounts side by side, or percentages as they are. */
internal enum class ChartView { Growth, Amounts, Percent }

/**
 * [metric] by fiscal year: one line per company that has it, over the fiscal years every one of those lines has
 * (oldest first), so indexing to the first year (= 100) uses a year each line really has. [leftOut] are the compared
 * companies whose numbers are too few for a line; one that did not load is not among them, the page says that itself.
 */
@Immutable
internal data class MetricSeries(
    val metric: NameMetric,
    val years: List<Int>,
    val series: List<ChartSeries>,
    val leftOut: List<String> = emptyList(),
) {
    val labels: List<String> get() = years.map { Fmt.period(PeriodKind.FY, it) }

    /** The first common fiscal year, the index base; null when the lines share no year. */
    val baseYear: Int? get() = years.firstOrNull()

    /** At least two years to draw. */
    val drawable: Boolean get() = years.size >= 2 && series.isNotEmpty()

    /** A line can start at 100 only from an amount above zero, and it reads as growth only while it stays there. */
    val canIndex: Boolean
        get() = metric.isMoney && metric != NameMetric.NetCash && series.all { s -> s.values.all { it != null && it > 0.0 } }

    /**
     * The company the title names: the one whose amount grew the most from [baseYear] to the last common year, or the
     * one with the highest percentage in that last year. Null when there is nothing to rank: fewer than two lines or
     * years, amounts that did not grow or cannot be indexed, a tie, or a number where higher says little (the change
     * in the share count).
     */
    val leader: String?
        get() {
            if (series.size < 2 || years.size < 2 || metric == NameMetric.Shares) return null
            val ranked = series.map { s ->
                val last = s.values.last() ?: return null
                s.name to if (metric.isMoney) last / (s.values.first() ?: return null) else last
            }
            if (metric.isMoney && !canIndex) return null
            val top = ranked.maxOf { it.second }
            if (metric.isMoney && top <= 1.0) return null
            return ranked.singleOrNull { it.second == top }?.first
        }
}

internal fun metricSeries(
    state: CompareNamesState,
    columns: List<CompareNameColumn>,
    metric: NameMetric = NameMetric.Revenue,
): MetricSeries {
    val byTicker = columns.associate { c ->
        val rows = annualRows(state, c.ticker)
        c.ticker to rows.map { it.fiscalYear }.distinct().mapNotNull { year ->
            figuresFor(rows, FilingKey(year))?.figure(metric)?.value?.takeIf { it.isFinite() }?.let { year to it }
        }.toMap()
    }.filterValues { it.isNotEmpty() }
    // A company with one year on record has no line, and would leave the others only that year.
    val lines = byTicker.filterValues { it.size >= 2 }.ifEmpty { byTicker }
    val years = lines.values.map { it.keys }.reduceOrNull { acc, ys -> acc intersect ys }.orEmpty().sorted()
    val series = columns.filter { it.ticker in lines }.map { c ->
        ChartSeries(
            name = c.ticker,
            values = years.map { y -> lines.getValue(c.ticker)[y] },
            subject = c.subject,
            // By its place in the comparison, so a company keeps its colour in every chart and every sort order.
            colorIndex = state.tickers.indexOf(c.ticker),
        )
    }
    return MetricSeries(
        metric = metric,
        years = years,
        series = if (years.isEmpty()) emptyList() else series,
        leftOut = columns.filter { !it.loadFailed && it.ticker !in lines }.map { it.ticker },
    )
}

/**
 * How [chart] can be drawn, the first one first. [currency] is the one all the companies report in: amounts in
 * different currencies do not share a scale, growth from the same starting point does. Empty when neither is honest.
 */
internal fun chartViews(chart: MetricSeries, currency: String?): List<ChartView> = when {
    !chart.metric.isMoney -> listOf(ChartView.Percent)
    else -> listOfNotNull(ChartView.Growth.takeIf { chart.canIndex }, ChartView.Amounts.takeIf { currency != null })
}

/**
 * The charts the person can pick from, in the order of the table's rows: every number at least one company has over
 * two years or more. Sales is always one of them. Value discipline is one score, not a yearly number.
 */
internal fun chartOptions(state: CompareNamesState, columns: List<CompareNameColumn>): List<MetricSeries> {
    val currency = commonCurrency(columns)
    return (NameMetric.entries - NameMetric.Discipline).map { metricSeries(state, columns, it) }
        .filter { it.metric == NameMetric.Revenue || (it.drawable && chartViews(it, currency).isNotEmpty()) }
}

/** The chart's title as a result where there is one ([MetricSeries.leader]), else what it shows. */
internal fun chartTitle(chart: MetricSeries): String {
    val label = metricLabel(chart.metric)
    val leader = chart.leader ?: return ResearchCopy.chartNeutral(label)
    return if (chart.metric.isMoney) {
        ResearchCopy.chartGrewMost(leader, label, chart.years.first())
    } else {
        ResearchCopy.chartHighest(leader, label, chart.years.last())
    }
}

/**
 * "Show chart" (5.26): the number the person picked ([metric]; sales when these companies do not have it), as growth
 * from the first common fiscal year, as amounts side by side on a shared scale, or as percentages.
 */
@Composable
internal fun CompareChart(
    state: CompareNamesState,
    columns: List<CompareNameColumn>,
    metric: NameMetric,
    onMetric: (NameMetric) -> Unit,
    mode: Int,
    onMode: (Int) -> Unit,
) {
    val options = remember(state, columns) { chartOptions(state, columns) }
    val chart = options.firstOrNull { it.metric == metric } ?: options.first()
    val currency = commonCurrency(columns)
    val views = chartViews(chart, currency)
    val view = (views.getOrNull(mode) ?: views.firstOrNull()).takeIf { chart.drawable }
    val label = metricLabel(chart.metric)
    val key = columns.map { it.ticker } + chart.metric.name
    Column {
        ChartPicker(options.map { it.metric }, chart.metric, onMetric)
        Spacer(Modifier.height(ThesisSpace.s))
        ChartCard(
            title = chartTitle(chart),
            subtitle = when (view) {
                ChartView.Growth -> ResearchCopy.chartIndexedSub(label)
                ChartView.Amounts -> ResearchCopy.chartSideSub(label)
                ChartView.Percent -> ResearchCopy.chartPercentSub(label)
                null -> null
            },
            source = ResearchCopy.CHART_SOURCE,
            legend = if (view == null || view == ChartView.Amounts) emptyList() else legendFor(chart.series),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
                if (view != null && views.size > 1) {
                    SegmentedControl(
                        options = listOf(ResearchCopy.CHART_INDEXED, ResearchCopy.CHART_SIDE_BY_SIDE),
                        selectedIndex = mode,
                        onSelect = onMode,
                    )
                }
                when (view) {
                    ChartView.Growth -> LineChart(
                        data = LineChartData(series = chart.series, xLabels = chart.labels, indexed = true),
                        valueFormat = { Fmt.number(it, 0) },
                        dataKey = key,
                    )
                    ChartView.Percent -> LineChart(
                        data = LineChartData(series = chart.series, xLabels = chart.labels),
                        valueFormat = { Fmt.pct(it, dp = 1) },
                        tickFormat = { Fmt.pct(it, dp = 0) },
                        dataKey = key,
                    )
                    ChartView.Amounts -> SmallMultiples(
                        items = chart.series.map { s -> SmallMultiple(title = s.name, values = s.values, xLabels = chart.labels) },
                        valueFormat = { Fmt.money(it, currency ?: "USD") },
                        // The zero gridline reads "$0" beside "$200B", not "$0.00".
                        tickFormat = { if (it == 0.0) "${Fmt.currencyPrefix(currency)}0" else Fmt.money(it, currency ?: "USD") },
                        dataKey = key,
                    )
                    null -> Text(
                        if (chart.drawable) ResearchCopy.CHART_NOT_FAIR else ResearchCopy.CHART_TOO_FEW_YEARS,
                        style = ThesisType.bodySmall,
                        color = LocalThesisPalette.current.ink2,
                    )
                }
                val notes = listOfNotNull(
                    ResearchCopy.CHART_NO_GROWTH.takeIf {
                        view == ChartView.Amounts && chart.metric != NameMetric.NetCash && !chart.canIndex
                    },
                    chart.leftOut.takeIf { it.isNotEmpty() && chart.series.isNotEmpty() }?.let(ResearchCopy::chartLeftOut),
                )
                notes.forEach { Text(it, style = ThesisType.caption, color = LocalThesisPalette.current.muted) }
            }
        }
    }
}

/** "Chart shows: Sales": a tap opens the numbers the chart can show. */
@Composable
private fun ChartPicker(options: List<NameMetric>, metric: NameMetric, onMetric: (NameMetric) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    val label = ResearchCopy.chartShows(metricLabel(metric))
    ThesisChip(
        // One line: at a large font size the number alone fits, and a screen reader still says the whole.
        label = if (LocalDensity.current.fontScale >= LARGE_FONT_SCALE) metricLabel(metric) else label,
        selected = false,
        onClick = { open = true },
        leadingIcon = ThesisIcons.Small.Customize,
        role = Role.Button,
        modifier = Modifier.semantics { contentDescription = label },
    )
    if (open) ChartPickSheet(options, metric, onMetric, onDismiss = { open = false })
}

/** The numbers the chart can show, each with what it means; a tap picks one and closes the sheet. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ChartPickSheet(options: List<NameMetric>, metric: NameMetric, onMetric: (NameMetric) -> Unit, onDismiss: () -> Unit) {
    ThesisSheet(onDismissRequest = onDismiss, title = ResearchCopy.CHART_PICK_TITLE) {
        Column(Modifier.selectableGroup().verticalScroll(rememberScrollState())) {
            options.forEach { option ->
                RadioRow(metricLabel(option), selected = option == metric, caption = metricDefinition(option)) {
                    onMetric(option)
                    onDismiss()
                }
            }
        }
    }
}
