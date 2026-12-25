package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.ValueDisciplineView
import com.thesis.mobile.ui.charts.kit.ChartSeries
import com.thesis.mobile.ui.components.CompareColumn
import com.thesis.mobile.ui.components.CompareRow
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.SourceLink
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.ScoreCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.Missing
import com.thesis.mobile.ui.format.PeriodKind
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/*
 * The figures, columns and rows of Compare companies (CompareNamesScreen), pure and unit-tested (CompareModelTest).
 */

// ---- Figures from a report's history rows (shared with What changed)

/**
 * One figure and, when it is missing, why (2.4): "Not reported" (absent from the company's report), "Does not apply"
 * (a margin on no sales, growth from zero) or "Not available yet" (a gap on our side, such as no prior year on record).
 */
@Immutable
internal data class Figure(val value: Double?, val missing: Missing = Missing.NotDisclosed) {
    companion object {
        val NotComputed = Figure(null, Missing.NotComputed)
        val NotMeaningful = Figure(null, Missing.NotMeaningful)
    }
}

/** One company's figures for one fiscal period ([key]), from the report's history rows. Margins in percent. */
@Immutable
internal data class PeriodFigures(
    val key: FilingKey,
    val revenue: Figure,
    val revenueGrowthPct: Figure,
    val grossMarginPct: Figure,
    val operatingMarginPct: Figure,
    val freeCashFlow: Figure,
    val fcfMarginPct: Figure,
    val netCash: Figure,
    val shares: Figure,
    val sharesChangePct: Figure,
    val eps: Figure,
    val netIncome: Figure = Figure(null),
    val netMarginPct: Figure = Figure(null),
    val cash: Figure = Figure(null),
    val debt: Figure = Figure(null),
)

private fun FinancialHistoryRowView.key(): FilingKey =
    FilingKey(fiscalYear, if (periodType.equals("quarterly", ignoreCase = true) || periodType.startsWith("q", ignoreCase = true)) fiscalQuarter else null)

/**
 * The figures of [key] in [rows] (each report's own history), or of the latest annual row when [key] is null.
 * Growth and share change compare with the same period a year earlier (the same quarter for a 10-Q).
 */
internal fun figuresFor(rows: List<FinancialHistoryRowView>, key: FilingKey? = null): PeriodFigures? {
    if (rows.isEmpty()) return null
    val row = if (key == null) {
        rows.filter { it.key().annual }.maxByOrNull { it.fiscalYear }
    } else {
        rows.firstOrNull { it.key() == key }
    } ?: return null
    val k = row.key()
    val prior = rows.firstOrNull { it.key() == FilingKey(k.fiscalYear - 1, k.quarter) }
    val scale = marginScale(rows)
    val revenue = row.revenue
    fun ratio(now: Double?, before: Double?): Figure = when {
        now == null -> Figure(null)
        before == null -> Figure.NotComputed
        before <= 0.0 -> Figure.NotMeaningful
        else -> Figure((now / before - 1.0) * 100.0)
    }
    fun share(part: Double?): Figure = when {
        part == null -> Figure(null)
        revenue == null -> Figure(null)
        revenue <= 0.0 -> Figure.NotMeaningful
        else -> Figure(part / revenue * 100.0)
    }
    // The company's own margin; on no sales there is none to report.
    fun margin(own: Double?): Figure =
        if (own == null && revenue != null && revenue <= 0.0) Figure.NotMeaningful else Figure(own?.times(scale))
    return PeriodFigures(
        key = k,
        revenue = Figure(revenue),
        revenueGrowthPct = ratio(revenue, prior?.revenue),
        grossMarginPct = margin(row.grossMargin),
        operatingMarginPct = margin(row.operatingMargin),
        freeCashFlow = Figure(row.freeCashFlow),
        fcfMarginPct = share(row.freeCashFlow),
        netCash = if (row.cashAndEquivalents != null && row.debtTotal != null) {
            Figure(row.cashAndEquivalents - row.debtTotal)
        } else {
            Figure(null)
        },
        shares = Figure(row.sharesOutstanding),
        sharesChangePct = ratio(row.sharesOutstanding, prior?.sharesOutstanding),
        eps = when {
            row.netIncome == null || row.sharesOutstanding == null -> Figure(null)
            row.sharesOutstanding <= 0.0 -> Figure.NotMeaningful
            else -> Figure(row.netIncome / row.sharesOutstanding)
        },
        netIncome = Figure(row.netIncome),
        netMarginPct = share(row.netIncome),
        cash = Figure(row.cashAndEquivalents),
        debt = Figure(row.debtTotal),
    )
}

// ---- Compare names model

/** The rows Compare names can show (5.26), in table order. The names are stored on the phone: never rename one. */
enum class NameMetric {
    Revenue, Growth, Gross, Operating, NetMargin, Fcf, NetIncome, FcfAmount, Eps, NetCash, Cash, Debt, Shares, Discipline;

    companion object {
        /** The rows of a table nobody customized. */
        val Usual: List<NameMetric> = listOf(Revenue, Growth, Gross, Operating, Fcf, NetCash, Shares, Discipline)

        /** The stored choice [names] as rows; the usual ones when nothing usable was stored. */
        fun of(names: List<String>?): List<NameMetric> =
            names?.mapNotNull { name -> entries.firstOrNull { it.name == name } }?.distinct()?.sorted()?.ifEmpty { null } ?: Usual
    }
}

/** A value-discipline score: [met] signals out of [available] (never a rating). */
@Immutable
internal data class DisciplineScore(val met: Int, val available: Int) {
    val ratio: Double? get() = if (available > 0) met.toDouble() / available else null
}

/**
 * One ticker column: its latest annual figures, or none when it has no report yet. [fyEnd] is the month its fiscal
 * year ends, when known (header "FY Sep-25").
 */
@Immutable
internal data class CompareNameColumn(
    val ticker: String,
    val company: String?,
    val figures: PeriodFigures?,
    val discipline: DisciplineScore?,
    val reportAt: Instant?,
    val hasReport: Boolean,
    val subject: Boolean,
    val fyEnd: YearMonth? = null,
    /** Its figures could not be loaded ([CompareNamesState.errors]): the header says so and offers "Try again". */
    val loadFailed: Boolean = false,
    /** The report the column's figures come from (its source sheet's "Open the AAPL FY2025 report"). */
    val reportId: String? = null,
    /** The company's annual filing at the SEC, when the figures come from there and not from a report. */
    val filingUrl: String? = null,
    /** What the company gave the SEC was read, so a column without figures is a company without any. */
    val filingsRead: Boolean = false,
    /** The currency the company reports in. */
    val currency: String = USD,
)

private const val USD = "USD"

/** The one currency every column with figures reports in; null when they differ, so no sum across them is honest. */
internal fun commonCurrency(columns: List<CompareNameColumn>): String? =
    columns.filter { it.figures != null }.map { it.currency }.distinct().let { if (it.size <= 1) it.firstOrNull() ?: USD else null }

private val NameMetric.isMoney: Boolean
    get() = when (this) {
        NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount, NameMetric.Eps, NameMetric.NetCash, NameMetric.Cash,
        NameMetric.Debt -> true
        else -> false
    }

/** The median of [metric] across [columns]; null for money in different currencies. */
private fun medianOf(columns: List<CompareNameColumn>, metric: NameMetric): Double? =
    if (metric.isMoney && commonCurrency(columns) == null) null else median(columns.mapNotNull { metricValue(it, metric) })

/** A name's yearly rows: its report's own, else (no report, or a report without any) what it gave the SEC. */
internal fun annualRows(state: CompareNamesState, ticker: String): List<FinancialHistoryRowView> =
    state.summaries[ticker]?.annualHistory.orEmpty().ifEmpty { state.companies[ticker]?.history.orEmpty() }

/** The newest annual filing on record: where the figures of a company without a report can be checked. */
private fun CompanyFactsView.annualFilingUrl(): String? = filings.firstOrNull { it.form in AnnualForms }?.url

private val AnnualForms = setOf("10-K", "20-F", "40-F")

/**
 * The names the table holds: the first [CompareTableModel.MAX_COLUMNS] (the kit table takes no more). Nothing
 * upstream caps a selection or a deep link yet (HANDOFF-E), so the screen does, and names the rest ([leftOutNames]).
 */
internal fun tableTickers(state: CompareNamesState): List<String> = state.tickers.take(CompareTableModel.MAX_COLUMNS)

/** The names past the table's [CompareTableModel.MAX_COLUMNS], said in a caption under it. */
internal fun leftOutNames(state: CompareNamesState): List<String> = state.tickers.drop(CompareTableModel.MAX_COLUMNS)

/**
 * Columns for [state]: the subject (the first ticker) first, then the other names with figures in their ticker
 * order, then the names without any, so the figures come before the gaps on a phone. At most
 * [CompareTableModel.MAX_COLUMNS] ([tableTickers]). [fiscalYearEnds] maps a ticker to the year-end of its latest
 * fiscal year (HANDOFF-E: not in the payload yet).
 */
internal fun compareNameColumns(
    state: CompareNamesState,
    disciplines: Map<String, ValueDisciplineView?>,
    fiscalYearEnds: Map<String, YearMonth> = emptyMap(),
): List<CompareNameColumn> = tableTickers(state).mapIndexed { i, t ->
    val summary = state.summaries[t]
    val company = state.companies[t]
    val ownRows = summary?.annualHistory?.isNotEmpty() == true
    val figures = figuresFor(annualRows(state, t))
    CompareNameColumn(
        ticker = t,
        company = summary?.companyName ?: company?.companyName,
        figures = figures,
        discipline = disciplines[t]?.let { DisciplineScore(it.score, it.availableSignals.takeIf { n -> n > 0 } ?: it.maxScore) },
        reportAt = parseInstant(summary?.generatedAt),
        hasReport = summary != null,
        subject = i == 0,
        fyEnd = fiscalYearEnds[t],
        loadFailed = figures == null && company == null && t in state.errors,
        reportId = summary?.reportId,
        filingUrl = if (ownRows) null else company?.annualFilingUrl(),
        filingsRead = company != null,
        currency = if (ownRows) USD else company?.historyCurrency ?: USD,
    )
}.withIndex().sortedBy { (i, c) -> if (i == 0) 0 else if (c.figures != null) 1 else 2 }.map { it.value }

/** The value [metric] sorts and medians on (discipline as its ratio). */
internal fun metricValue(column: CompareNameColumn, metric: NameMetric): Double? {
    val value = if (metric == NameMetric.Discipline) column.discipline?.ratio else figureOf(column, metric)?.value
    return value?.takeIf { it.isFinite() }
}

private fun figureOf(column: CompareNameColumn, metric: NameMetric): Figure? {
    val f = column.figures ?: return null
    return when (metric) {
        NameMetric.Revenue -> f.revenue
        NameMetric.Growth -> f.revenueGrowthPct
        NameMetric.Gross -> f.grossMarginPct
        NameMetric.Operating -> f.operatingMarginPct
        NameMetric.NetMargin -> f.netMarginPct
        NameMetric.Fcf -> f.fcfMarginPct
        NameMetric.NetIncome -> f.netIncome
        NameMetric.FcfAmount -> f.freeCashFlow
        NameMetric.Eps -> f.eps
        NameMetric.NetCash -> f.netCash
        NameMetric.Cash -> f.cash
        NameMetric.Debt -> f.debt
        NameMetric.Shares -> f.sharesChangePct
        NameMetric.Discipline -> null
    }
}

internal fun metricLabel(metric: NameMetric): String = when (metric) {
    NameMetric.Revenue -> ResearchCopy.ROW_REVENUE
    NameMetric.Growth -> ResearchCopy.ROW_GROWTH
    NameMetric.Gross -> ResearchCopy.ROW_GROSS
    NameMetric.Operating -> ResearchCopy.ROW_OPERATING
    NameMetric.NetMargin -> ResearchCopy.ROW_NET_MARGIN
    NameMetric.Fcf -> ResearchCopy.ROW_FCF
    NameMetric.NetIncome -> ResearchCopy.ROW_NET_INCOME
    NameMetric.FcfAmount -> ResearchCopy.ROW_FCF_FULL
    NameMetric.Eps -> ResearchCopy.ROW_EPS
    NameMetric.NetCash -> ResearchCopy.ROW_NET_CASH
    NameMetric.Cash -> ResearchCopy.ROW_CASH
    NameMetric.Debt -> ResearchCopy.ROW_DEBT
    NameMetric.Shares -> ResearchCopy.ROW_SHARES
    NameMetric.Discipline -> ResearchCopy.ROW_DISCIPLINE
}

/** A formatted value; one of the three words when missing (never a dash). */
internal fun formatMetric(
    metric: NameMetric,
    value: Double?,
    missing: Missing = Missing.NotDisclosed,
    currency: String = USD,
): String = when (metric) {
    NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount, NameMetric.Eps, NameMetric.NetCash, NameMetric.Cash,
    NameMetric.Debt -> Fmt.money(value, currency, missing)
    NameMetric.Growth, NameMetric.Shares -> Fmt.signedPct(value, missing = missing)
    NameMetric.Gross, NameMetric.Operating, NameMetric.NetMargin, NameMetric.Fcf -> Fmt.pct(value, dp = 1, missing = missing)
    NameMetric.Discipline -> if (value == null) Fmt.missing(missing) else Fmt.pct(value * 100.0, dp = 0)
}

/**
 * Why a company has no figures at all, from its true cause: its reports were read and hold no yearly ones ("Not
 * reported"), or Thesis does not have them (nothing found yet, or the load failed: "Not available yet").
 */
private fun noFigures(column: CompareNameColumn): Missing =
    if (column.filingsRead) Missing.NotDisclosed else Missing.NotComputed

/** A cell's text: the figure, or the word that says why there is none. Never empty. */
internal fun cellText(column: CompareNameColumn, metric: NameMetric, disciplineAsShare: Boolean = false): String {
    if (metric == NameMetric.Discipline) {
        // Only a Deep Dive checks these, so a company without one has none yet.
        val d = column.discipline?.takeIf { it.available > 0 } ?: return Fmt.NOT_COMPUTED
        return if (disciplineAsShare) formatMetric(metric, d.ratio) else ResearchCopy.signalsMet(d.met, d.available)
    }
    val fig = figureOf(column, metric) ?: return Fmt.missing(noFigures(column))
    // A figure that is no number (a division that has no answer) reads "Does not apply" through Fmt.
    return formatMetric(metric, fig.value, fig.missing, column.currency)
}

/**
 * The value-discipline row reads in one unit: "4 of 6" in every cell and "3.5 of 6" as the median when every scored
 * name has the same number of signals available; otherwise the counts are not comparable, so every cell and the
 * median read as the share of signals met ("50%") and the counts stay in the source sheet.
 */
internal fun disciplineSharesOneBasis(columns: List<CompareNameColumn>): Boolean =
    columns.mapNotNull { it.discipline?.available?.takeIf { n -> n > 0 } }.distinct().size <= 1

/** The value-discipline median in the row's unit ([disciplineSharesOneBasis]); null with fewer than two scores. */
internal fun disciplineMedianText(columns: List<CompareNameColumn>): String {
    val scored = columns.mapNotNull { it.discipline?.takeIf { d -> d.available > 0 } }
    if (disciplineSharesOneBasis(columns)) {
        val med = median(scored.map { it.met.toDouble() }) ?: return Fmt.missing(Missing.NotMeaningful)
        return ResearchCopy.signalsMetMedian(med, scored.first().available)
    }
    return formatMetric(NameMetric.Discipline, median(scored.mapNotNull { it.ratio }), Missing.NotMeaningful)
}

/** The median of [values] (finite only), or null with fewer than two. */
internal fun median(values: List<Double>): Double? {
    val v = values.filter { it.isFinite() }.sorted()
    if (v.size < 2) return null
    val mid = v.size / 2
    return if (v.size % 2 == 1) v[mid] else (v[mid - 1] + v[mid]) / 2.0
}

/**
 * [columns] sorted by [metric], highest first or, without [highFirst], lowest first; gaps last either way. The order
 * is kept for ties and when [metric] is null.
 */
internal fun sortColumns(columns: List<CompareNameColumn>, metric: NameMetric?, highFirst: Boolean = true): List<CompareNameColumn> {
    if (metric == null) return columns
    fun rank(c: CompareNameColumn) = (metricValue(c, metric) ?: 0.0).let { if (highFirst) -it else it }
    return columns.withIndex()
        .sortedWith(compareBy({ metricValue(it.value, metric) == null }, { rank(it.value) }, { it.index }))
        .map { it.value }
}

/** The numbers the table can be sorted by: the shown ones, without money when the companies report in different currencies. */
internal fun sortOptions(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): List<NameMetric> =
    shownMetrics(columns, chosen).filter { !it.isMoney || commonCurrency(columns) != null }

/** "FY2025" / "Q3 FY25" for a key. */
internal fun periodLabel(key: FilingKey): String =
    if (key.annual) Fmt.period(PeriodKind.FY, key.fiscalYear) else Fmt.period(PeriodKind.Q, key.fiscalYear, key.quarter)

/** A column's period header: "FY Sep-25" once its year-end is known, else "FY2025"; what is missing otherwise. */
private fun columnPeriod(column: CompareNameColumn): String = when {
    column.loadFailed -> ResearchCopy.COLUMN_LOAD_FAILED
    column.figures == null -> Fmt.missing(noFigures(column))
    column.figures.key.annual && column.fyEnd != null ->
        Fmt.period(PeriodKind.FY, column.figures.key.fiscalYear, fyEnd = column.fyEnd, header = true)
    else -> periodLabel(column.figures.key)
}

private fun formOf(column: CompareNameColumn): String? = when {
    column.figures == null && !column.hasReport -> null
    // A summary names no form, and a 20-F or 40-F filer's annual report is not a 10-K (2.4): say what it is.
    column.figures?.key?.annual != false -> ResearchCopy.FORM_ANNUAL
    else -> ResearchCopy.FORM_QUARTERLY
}

/**
 * "Yearly report · Deep Dive of 12 Nov" (the report's date; the payload has no filed date yet), for "Copy as table". The table's
 * header shows the form only, so four columns stay as narrow as their figures on a phone.
 */
private fun filingLine(column: CompareNameColumn, fmt: Fmt, zone: ZoneId): String? {
    val form = formOf(column)?.let { if (column.currency == USD) it else "$it, ${column.currency}" } ?: return null
    val at = column.reportAt ?: return form
    return ResearchCopy.formBuilt(form, fmt.shortDate(at.atZone(zone).toLocalDate()))
}

/**
 * The table (#30) for [columns] (already sorted): one column per ticker (ticker over its fiscal period, then the
 * filing line), one row per [NameMetric], and the peer median per row in the basis column ("Median"; with
 * tickers as columns, the median across them is one value per row; value discipline as the median share of
 * signals met), on `surface2` (`deltaIsMedian`). No row is put on `surface2`: the kit's `median` row flag means a
 * median row, and the median here is a column; the sorted row is said in the caption under the table.
 */
/**
 * The rows the table shows: the [chosen] ones, except value discipline when no column has a score (a summary cached
 * before it carried one): a row of "Not available yet" would be untrue, since the Deep Dive did do the checks.
 */
internal fun shownMetrics(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): List<NameMetric> =
    if (columns.any { it.discipline != null }) chosen else (chosen - NameMetric.Discipline).ifEmpty { chosen }

internal fun compareNamesTable(
    columns: List<CompareNameColumn>,
    chosen: List<NameMetric> = NameMetric.Usual,
): CompareTableModel =
    CompareTableModel(
        columns = columns.map { c ->
            CompareColumn(
                // Two header lines in one cell until the kit grows a title line (HANDOFF-E, WP-K).
                period = "${c.ticker}\n${columnPeriod(c)}",
                action = KitCopy.TRY_AGAIN.takeIf { c.loadFailed },
                // No form line: "Latest year" and the period already say it is the annual filing, and the header
                // stays one line shorter on a phone. The form is in Copy as table and the source sheet.
                filing = null,
                subject = c.subject,
            )
        },
        rows = shownMetrics(columns, chosen).map { m ->
            val med = medianOf(columns, m)
            val share = !disciplineSharesOneBasis(columns)
            CompareRow(
                label = metricLabel(m),
                values = columns.map { cellText(it, m, disciplineAsShare = share) },
                delta = if (m == NameMetric.Discipline) disciplineMedianText(columns) else formatMetric(m, med, Missing.NotMeaningful, commonCurrency(columns) ?: USD),
            )
        },
        labelHeader = ResearchCopy.LATEST_FY,
        deltaHeader = ResearchCopy.MEDIAN,
        missingDelta = Fmt.NA,
        // The median column sits on surface2, as 5.26's median row would, so it does not read as one more name.
        deltaIsMedian = true,
    )

/**
 * A metric's label in "Copy as table", with the unit of its plain-number cells. [currency] is the one every column
 * reports in; null when they differ, and the filing line then names each column's own.
 */
internal fun metricTsvLabel(metric: NameMetric, currency: String? = USD): String = when (metric) {
    NameMetric.Revenue -> ResearchCopy.withUnit(ResearchCopy.ROW_REVENUE, ResearchCopy.unitBillions(currency))
    NameMetric.Growth -> ResearchCopy.withUnit(ResearchCopy.ROW_GROWTH, ResearchCopy.UNIT_PCT)
    NameMetric.Gross -> ResearchCopy.withUnit(ResearchCopy.ROW_GROSS, ResearchCopy.UNIT_PCT)
    NameMetric.Operating -> ResearchCopy.withUnit(ResearchCopy.ROW_OPERATING, ResearchCopy.UNIT_PCT)
    NameMetric.NetMargin -> ResearchCopy.withUnit(ResearchCopy.ROW_NET_MARGIN, ResearchCopy.UNIT_PCT)
    NameMetric.NetIncome -> ResearchCopy.withUnit(ResearchCopy.ROW_NET_INCOME, ResearchCopy.unitBillions(currency))
    NameMetric.FcfAmount -> ResearchCopy.withUnit(ResearchCopy.ROW_FCF_FULL, ResearchCopy.unitBillions(currency))
    NameMetric.Eps -> ResearchCopy.withUnit(ResearchCopy.ROW_EPS, currency ?: ResearchCopy.UNIT_OWN_CURRENCY)
    NameMetric.Cash -> ResearchCopy.withUnit(ResearchCopy.ROW_CASH, ResearchCopy.unitBillions(currency))
    NameMetric.Debt -> ResearchCopy.withUnit(ResearchCopy.ROW_DEBT, ResearchCopy.unitBillions(currency))
    NameMetric.Fcf -> ResearchCopy.withUnit(ResearchCopy.ROW_FCF, ResearchCopy.UNIT_PCT)
    NameMetric.NetCash -> ResearchCopy.withUnit(ResearchCopy.ROW_NET_CASH, ResearchCopy.unitBillions(currency))
    NameMetric.Shares -> ResearchCopy.withUnit(ResearchCopy.ROW_SHARES, ResearchCopy.UNIT_PCT)
    NameMetric.Discipline -> ResearchCopy.withUnit(ResearchCopy.ROW_DISCIPLINE_SIGNALS, ResearchCopy.UNIT_PCT)
}

/** A metric's value as a plain number for a spreadsheet, in the unit of [metricTsvLabel]; empty when missing. */
private fun metricRaw(metric: NameMetric, value: Double?): String = when (metric) {
    NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount, NameMetric.NetCash, NameMetric.Cash, NameMetric.Debt ->
        rawCell(value?.div(1e9), 2)
    NameMetric.Eps -> rawCell(value, 2)
    NameMetric.Discipline -> rawCell(value?.times(100.0), 1)
    else -> rawCell(value, 1)
}

/**
 * "Copy as table" (5.26): tab-separated plain numbers that Excel and Sheets read as numbers (ASCII minus, no
 * grouping, the unit in each row label: "Sales (USD bn)"). Header lines: tickers, fiscal periods, filings; then
 * one line per metric with the peer median last. A missing value is an empty cell, so a spreadsheet reads numbers only.
 */
internal fun compareNamesTsv(
    columns: List<CompareNameColumn>,
    fmt: Fmt,
    zone: ZoneId,
    chosen: List<NameMetric> = NameMetric.Usual,
): String {
    fun cell(s: String?) = s.orEmpty().replace('\t', ' ').replace('\n', ' ').trim()
    val lines = mutableListOf<List<String>>()
    lines += listOf(ResearchCopy.METRIC) + columns.map { it.ticker } + ResearchCopy.MEDIAN
    lines += listOf(ResearchCopy.PERIOD) + columns.map { columnPeriod(it) } + ""
    lines += listOf(ResearchCopy.FILING) + columns.map { cell(filingLine(it, fmt, zone)) } + ""
    shownMetrics(columns, chosen).forEach { m ->
        val med = medianOf(columns, m)
        lines += listOf(metricTsvLabel(m, commonCurrency(columns))) + columns.map { metricRaw(m, metricValue(it, m)) } + metricRaw(m, med)
    }
    return lines.joinToString("\n") { line -> line.joinToString("\t") { cell(it) } }
}

/**
 * The row the screen title speaks of: operating margin when two or more names have it, else revenue when two or
 * more have that, else null. Only a row among the [chosen] ones: the title never speaks of a figure left out.
 */
internal fun headlineMetric(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): NameMetric? =
    listOf(NameMetric.Operating, NameMetric.Revenue).filter { it in chosen }.firstOrNull { ranks(columns, it) }

/** The row a column-header tap sorts by until a figure picks another: the title's, else the first that ranks names. */
internal fun sortMetricFor(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): NameMetric =
    headlineMetric(columns, chosen)
        ?: sortOptions(columns, chosen).firstOrNull { ranks(columns, it) }
        ?: chosen.firstOrNull()
        ?: NameMetric.Revenue

private fun ranks(columns: List<CompareNameColumn>, metric: NameMetric): Boolean = columns.count { metricValue(it, metric) != null } >= 2

/**
 * The screen title as a result: the widest operating margin, else the largest revenue (principle 4). The group
 * ("of the three") counts only the names that have the figure ("of the two with this number"). Revenue in different
 * currencies ranks nobody.
 */
internal fun compareNamesHeadline(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): String? {
    val metric = headlineMetric(columns, chosen) ?: return null
    if (metric.isMoney && commonCurrency(columns) == null) return null
    val ranked = columns.filter { metricValue(it, metric) != null }
    val first = ranked.maxBy { metricValue(it, metric)!! }.ticker
    return if (metric == NameMetric.Operating) {
        ResearchCopy.widestMarginHeadline(first, ranked.size, columns.size)
    } else {
        ResearchCopy.largestRevenueHeadline(first, ranked.size, columns.size)
    }
}

/** What a row measures, in one sentence: the source sheet, and the row's line where the person picks the rows. */
internal fun metricDefinition(metric: NameMetric): String = when (metric) {
    NameMetric.Revenue -> ResearchCopy.DEF_REVENUE
    NameMetric.Growth -> ResearchCopy.DEF_GROWTH
    NameMetric.Gross -> ResearchCopy.DEF_GROSS
    NameMetric.Operating -> ResearchCopy.DEF_OPERATING
    NameMetric.NetMargin -> ResearchCopy.DEF_NET_MARGIN
    NameMetric.Fcf -> ResearchCopy.DEF_FCF
    NameMetric.NetIncome -> ResearchCopy.DEF_NET_INCOME
    NameMetric.FcfAmount -> ResearchCopy.DEF_FCF_AMOUNT
    NameMetric.Eps -> ResearchCopy.DEF_EPS
    NameMetric.NetCash -> ResearchCopy.DEF_NET_CASH
    NameMetric.Cash -> ResearchCopy.DEF_CASH
    NameMetric.Debt -> ResearchCopy.DEF_DEBT
    NameMetric.Shares -> ResearchCopy.DEF_SHARES
    NameMetric.Discipline -> ResearchCopy.DEF_DISCIPLINE
}

/** What a tapped cell is and where it comes from (#47). */
internal fun compareNamesSource(
    column: CompareNameColumn,
    metric: NameMetric,
    discipline: ValueDisciplineView?,
    /** Opens a filing at the SEC: the way to check a figure of a company without a report. */
    onOpenFiling: ((url: String) -> Unit)? = null,
    /** Opens the column's report; with it the sheet ends on "Open the AAPL FY2025 report" (#47). */
    onOpenReport: ((reportId: String, ticker: String) -> Unit)? = null,
): SourceInfo {
    val period = column.figures?.key?.let(::periodLabel)
    val derivation = when (metric) {
        NameMetric.Growth -> ResearchCopy.DERIVE_GROWTH
        NameMetric.NetMargin -> ResearchCopy.DERIVE_NET_MARGIN
        NameMetric.Fcf -> ResearchCopy.DERIVE_FCF
        NameMetric.Eps -> ResearchCopy.DERIVE_EPS
        NameMetric.NetCash -> ResearchCopy.DERIVE_NET_CASH
        NameMetric.Shares -> ResearchCopy.DERIVE_SHARES
        NameMetric.Discipline -> ResearchCopy.DERIVE_DISCIPLINE
        else -> null
    }
    return SourceInfo(
        metric = listOfNotNull("${column.ticker} ${metricLabel(metric).replaceFirstChar { it.lowercase() }}", period).joinToString(", "),
        definition = metricDefinition(metric),
        form = formOf(column),
        period = period,
        derivation = derivation,
        inputs = if (metric == NameMetric.Discipline) {
            discipline?.signals.orEmpty().map { it.label to (ResearchCopy.humanize(it.status) ?: Fmt.NOT_COMPUTED) }
        } else {
            emptyList()
        },
        evidence = listOfNotNull(
            column.reportId?.let { id ->
                onOpenReport?.let { open ->
                    SourceLink(ScoreCopy.openSourceReport(column.ticker, period), { open(id, column.ticker) }, external = false)
                }
            },
            column.filingUrl?.let { url -> onOpenFiling?.let { open -> SourceLink(ResearchCopy.OPEN_FILING, { open(url) }) } },
        ),
    )
}

/**
 * Revenue by fiscal year for the chart: one line per column that has annual revenue, over the fiscal years every
 * one of those lines has (oldest first), so indexing to the first year (= 100) uses a year each line really has.
 */
@Immutable
internal data class RevenueSeries(val years: List<Int>, val series: List<ChartSeries>) {
    val labels: List<String> get() = years.map { Fmt.period(PeriodKind.FY, it) }

    /** The first common fiscal year, the index base; null when the lines share no year. */
    val baseYear: Int? get() = years.firstOrNull()

    /**
     * The line that grew revenue the most from [baseYear] to the last common year, or null with fewer than two
     * lines or fewer than two common years (nothing to rank).
     */
    val leader: String?
        get() {
            if (series.size < 2 || years.size < 2) return null
            return series.mapNotNull { s ->
                val first = s.values.firstOrNull()
                val last = s.values.lastOrNull()
                if (first != null && last != null && first > 0.0) s.name to last / first else null
            }.takeIf { it.size >= 2 }?.maxByOrNull { it.second }?.first
        }
}

internal fun revenueSeries(
    state: CompareNamesState,
    columns: List<CompareNameColumn>,
): RevenueSeries {
    val byTicker = columns.associate { c ->
        c.ticker to annualRows(state, c.ticker)
            .filter { it.key().annual && it.revenue != null && it.revenue.isFinite() }
            .associate { it.fiscalYear to it.revenue!! }
    }.filterValues { it.isNotEmpty() }
    val years = byTicker.values.map { it.keys }.reduceOrNull { acc, ys -> acc intersect ys }.orEmpty().sorted()
    val series = columns.filter { it.ticker in byTicker }.mapIndexed { i, c ->
        ChartSeries(name = c.ticker, values = years.map { y -> byTicker.getValue(c.ticker)[y] }, subject = c.subject, colorIndex = i)
    }
    return RevenueSeries(years, if (years.isEmpty()) emptyList() else series)
}
