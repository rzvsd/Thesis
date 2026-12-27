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
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.countsLike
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
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/*
 * The chart of Compare companies: one number the person picks, by fiscal year or by quarter. The model is pure and unit-tested
 * (CompareModelTest).
 */

/** How a number can be drawn: every line from 100, each company's amounts side by side, or percentages as they are. */
internal enum class ChartView { Growth, Amounts, Percent }

/**
 * [metric] by fiscal year, or by quarter when the table holds quarters: one line per company that has it, also when the
 * company stands in the table twice, from the first to the last period that every one of those lines has, so indexing to
 * the first one (= 100) uses a period each line really has. A period in between that a company does not have is a gap in
 * its line. [leftOut] are the compared companies whose numbers are too few for a line; one that did not load is not among
 * them, the page says that itself.
 *
 * Quarters stand under each other by their months, never by their name: Apple's Q4 and Microsoft's Q1 are both July to
 * September. [byMonths]: the companies name them differently, so [periods] are calendar quarters and the axis says the
 * months; [shifted] are the companies whose own quarters are not exactly those months, with one of theirs.
 */
@Immutable
internal data class MetricSeries(
    val metric: NameMetric,
    val periods: List<FilingKey>,
    val series: List<ChartSeries>,
    val leftOut: List<String> = emptyList(),
    val byMonths: Boolean = false,
    val shifted: List<ShiftedQuarter> = emptyList(),
    /** The companies that have counted their sales anew: what they counted the old way is not in the line. */
    val recounted: List<String> = emptyList(),
    /** Where each period of a company stands on the axis, by ticker ([placesOf]). */
    val places: Map<String, Map<FilingKey, Int>> = emptyMap(),
) {
    val labels: List<String> get() = periods.map(::label)
    val quarterly: Boolean get() = periods.any { !it.annual }

    fun label(period: FilingKey): String = if (byMonths) PeriodCopy.calendarQuarter(period.fiscalYear, period.quarter ?: 1) else periodName(period)

    /** At least two periods to draw. */
    val drawable: Boolean get() = periods.size >= 2 && series.isNotEmpty()

    /** A line can start at 100 only from an amount above zero, and it reads as growth only while it stays there. */
    val canIndex: Boolean
        get() = metric.isMoney && metric != NameMetric.NetCash && series.all { s -> s.values.all { it == null || it > 0.0 } }

    /**
     * The company the title names: the one whose amount grew the most from the first common period to the last, or the
     * one with the highest percentage in that last one. Null when there is nothing to rank: fewer than two lines or
     * periods, amounts that did not grow or cannot be indexed, amounts of two different quarters (Christmas against
     * summer is no growth), a tie, or a number where higher says little (the change in the share count).
     */
    val leader: String?
        get() {
            if (series.size < 2 || periods.size < 2 || metric == NameMetric.Shares) return null
            if (metric.isMoney && periods.first().quarter != periods.last().quarter) return null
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

/** [company]'s own [months] stand on the axis under [under], where [most] of them lie, or else because the place is free. */
@Immutable
internal data class ShiftedQuarter(val company: String, val months: String, val under: String, val most: Boolean = true)

/** One period of one company: its number, and where it stands on the axis ([slot], in quarters). */
private class ChartPoint(val key: FilingKey, val row: FinancialHistoryRowView, val slot: Int, val value: Double)

private val FinancialHistoryRowView.key: FilingKey get() = FilingKey(fiscalYear, fiscalQuarter)

/** The day in the middle of a quarter; null for a year, and while the days are not known. */
private val FinancialHistoryRowView.middle: LocalDate?
    get() {
        val last = parseDay(periodEnd)?.takeIf { fiscalQuarter != null } ?: return null
        val first = parseDay(periodStart) ?: last.minusMonths(3).plusDays(1)
        return first.plusDays(ChronoUnit.DAYS.between(first, last) / 2)
    }

/** The calendar quarter a day lies in, counted as [FilingKey.order] counts. */
private val LocalDate.slot: Int get() = year * QUARTERS + (monthValue + 2) / 3

/**
 * Where the periods of one company stand on the axis, each in a place of its own. A quarter stands in the calendar quarter
 * its middle lies in, and all of them are as far from their own names as most are: with quarters of 12, 12, 12 and 16 weeks
 * (Costco) the second and the third both have their middle in January to March. Only a quarter that is far from that
 * place, from before the company moved its fiscal year, goes by its own months.
 */
internal fun placesOf(rows: List<FinancialHistoryRowView>): Map<FilingKey, Int> {
    val apart = rows.mapNotNull { row -> row.middle?.let { row.key.order - it.slot } }
        .groupingBy { it }.eachCount().maxByOrNull { it.value }?.key ?: 0
    val places = rows.associate { row ->
        val usual = row.key.order - apart
        val middle = row.middle
        val near = middle == null || usual in middle.minusDays(NEAR_DAYS).slot..middle.plusDays(NEAR_DAYS).slot
        row.key to if (near) usual else middle!!.slot
    }
    return if (places.values.distinct().size == places.size) places else places.mapValues { (key, _) -> key.order - apart }
}

/** The middle of a quarter of 12 or 16 weeks lies at most two weeks outside its place. */
private const val NEAR_DAYS = 21L

/** The other way round of [FilingKey.order]. */
private fun quarterAt(order: Int): FilingKey = FilingKey((order - 1).floorDiv(QUARTERS), (order - 1).mod(QUARTERS) + 1)

private const val QUARTERS = 4

/** What a company has at the end of a period does not depend on how it counts its sales; what it earns in it does. */
internal val NameMetric.isBalance: Boolean
    get() = this == NameMetric.Cash || this == NameMetric.Debt || this == NameMetric.NetCash || this == NameMetric.Shares

internal fun metricSeries(
    state: CompareNamesState,
    columns: List<CompareNameColumn>,
    metric: NameMetric = NameMetric.Revenue,
): MetricSeries {
    val quarterly = isQuarterly(state)
    val companies = columns.distinctBy { it.ticker }
    val recounted = mutableSetOf<String>()
    val places = companies.associate { it.ticker to placesOf(compareRows(state, it.ticker, quarterly)) }
    val byTicker = companies.associate { c ->
        val rows = compareRows(state, c.ticker, quarterly)
        val newest = rows.maxByOrNull { it.fiscalYear * QUARTERS + (it.fiscalQuarter ?: 0) }
        c.ticker to rows.mapNotNull { row ->
            val key = row.key
            val value = figuresFor(rows, key)?.figure(metric)?.value?.takeIf { it.isFinite() } ?: return@mapNotNull null
            if (!metric.isBalance && !row.countsLike(newest!!)) {
                recounted += c.name
                return@mapNotNull null
            }
            ChartPoint(key, row, places.getValue(c.ticker).getValue(key), value)
        }.associateBy { it.slot }
    }.filterValues { it.isNotEmpty() }
    // A company with one period on record has no line, and would leave the others only that one.
    val lines = byTicker.filterValues { it.size >= 2 }.ifEmpty { byTicker }
    val common = lines.values.map { it.keys }.reduceOrNull { acc, ys -> acc intersect ys }.orEmpty()
    val slots = if (common.isEmpty()) emptyList() else (common.min()..common.max() step if (quarterly) 1 else QUARTERS).toList()
    // How far each company's own names are from the calendar: one distance for all of them, and those names fit every line.
    val apart = lines.values.flatMap { it.values }.map { it.key.order - it.slot }.distinct()
    val byMonths = quarterly && apart.size > 1
    fun periodAt(slot: Int): FilingKey = when {
        !quarterly -> FilingKey(slot / QUARTERS)
        byMonths -> quarterAt(slot)
        else -> quarterAt(slot + apart.single())
    }
    val shifted = if (!byMonths || slots.isEmpty()) emptyList() else companies.mapNotNull { c ->
        val last = lines[c.ticker]?.get(common.max()) ?: return@mapNotNull null
        val under = quarterAt(last.slot).let { PeriodCopy.calendarQuarter(it.fiscalYear, it.quarter ?: 1) }
        PeriodCopy.months(last.row.periodStart, last.row.periodEnd)?.takeIf { last.row.periodStart != null && it != under }
            ?.let { ShiftedQuarter(c.name, it, under, most = last.row.middle?.slot == last.slot) }
    }
    val order = tablePicks(state).map { it.ticker }.distinct()
    val series = companies.filter { it.ticker in lines }.map { c ->
        ChartSeries(
            name = c.name,
            values = slots.map { lines.getValue(c.ticker)[it]?.value },
            subject = columns.any { it.ticker == c.ticker && it.subject },
            // By its place in the comparison, so a company keeps its colour in every chart and every sort order.
            colorIndex = order.indexOf(c.ticker),
        )
    }
    return MetricSeries(
        metric = metric,
        periods = slots.map(::periodAt),
        series = if (slots.isEmpty()) emptyList() else series,
        leftOut = companies.filter { !it.loadFailed && it.ticker !in lines }.map { it.name },
        byMonths = byMonths,
        shifted = shifted,
        recounted = recounted.toList(),
        places = places,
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

/** The last period of a chart that ends before a period in the table, because not every company has that one yet; else null. */
internal fun chartEndsEarly(chart: MetricSeries, columns: List<CompareNameColumn>): String? {
    val last = chart.periods.lastOrNull()?.takeIf { chart.drawable && chart.series.size > 1 } ?: return null
    fun place(c: CompareNameColumn): Int? = c.figures?.key?.let { if (chart.byMonths) chart.places[c.ticker]?.get(it) else it.order }
    return chart.label(last).takeIf { columns.any { c -> (place(c) ?: 0) > last.order } }
}

/** The chart's title as a result where there is one ([MetricSeries.leader]), else what it shows. */
internal fun chartTitle(chart: MetricSeries): String {
    val label = metricLabel(chart.metric)
    val leader = chart.leader ?: return ResearchCopy.chartNeutral(label, chart.quarterly)
    return if (chart.metric.isMoney) {
        ResearchCopy.chartGrewMost(leader, label, chart.labels.first())
    } else {
        ResearchCopy.chartHighest(leader, label, chart.labels.last())
    }
}

/** Lines that hardly move need a decimal on the scale: without one it would read 101, 101. */
internal fun scaleDecimals(chart: MetricSeries, view: ChartView): Int {
    val shown = chart.series.flatMap { s ->
        val start = s.values.firstNotNullOfOrNull { it }
        s.values.filterNotNull().map { if (view == ChartView.Growth && start != null) it / start * 100 else it }
    }
    return if (shown.isNotEmpty() && shown.max() - shown.min() < SMALL_SPREAD) 1 else 0
}

private const val SMALL_SPREAD = 3.0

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
    val quarterly = isQuarterly(state)
    val key = chart.series.map { it.name } + chart.metric.name + quarterly.toString()
    Column {
        ChartPicker(options.map { it.metric }, chart.metric, onMetric)
        Spacer(Modifier.height(ThesisSpace.s))
        ChartCard(
            title = chartTitle(chart),
            subtitle = when (view) {
                ChartView.Growth -> ResearchCopy.chartIndexedSub(label, quarterly, chart.series.size)
                ChartView.Amounts -> ResearchCopy.chartSideSub(label, quarterly, chart.series.size)
                ChartView.Percent -> ResearchCopy.chartPercentSub(label, quarterly)
                null -> null
            },
            source = ResearchCopy.chartSource(quarterly),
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
                        valueFormat = { Fmt.number(it, scaleDecimals(chart, view)) },
                        dataKey = key,
                    )
                    ChartView.Percent -> LineChart(
                        data = LineChartData(series = chart.series, xLabels = chart.labels),
                        valueFormat = { Fmt.pct(it, dp = 1) },
                        tickFormat = { Fmt.pct(it, dp = scaleDecimals(chart, view)) },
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
                        if (chart.drawable) ResearchCopy.CHART_NOT_FAIR else ResearchCopy.chartTooFew(quarterly),
                        style = ThesisType.bodySmall,
                        color = LocalThesisPalette.current.ink2,
                    )
                }
                val notes = listOfNotNull(
                    ResearchCopy.CHART_NO_GROWTH.takeIf {
                        view == ChartView.Amounts && chart.metric != NameMetric.NetCash && !chart.canIndex
                    },
                    chartEndsEarly(chart, columns)?.let { ResearchCopy.chartEndsAt(it, quarterly) },
                    ResearchCopy.CHART_BY_MONTHS.takeIf { view != null && chart.byMonths },
                    *chart.shifted.takeIf { view != null }.orEmpty().map { ResearchCopy.chartShifted(it.company, it.months, it.under, it.most) }.toTypedArray(),
                    chart.recounted.takeIf { it.isNotEmpty() }?.let { ResearchCopy.chartRecounted(it, quarterly) },
                    chart.leftOut.takeIf { it.isNotEmpty() && chart.series.isNotEmpty() }?.let { ResearchCopy.chartLeftOut(it, quarterly) },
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
