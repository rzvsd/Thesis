package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompareNamesState
import com.thesis.mobile.model.ComparePick
import com.thesis.mobile.model.FinancialHistoryRowView
import com.thesis.mobile.model.ReportPeriod
import com.thesis.mobile.model.ValueDisciplineView
import com.thesis.mobile.model.countsLike
import com.thesis.mobile.model.isRecounted
import com.thesis.mobile.ui.components.CompareColumn
import com.thesis.mobile.ui.components.CompareRow
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.SourceLink
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.copy.PeriodCopy
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.copy.ScoreCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.Missing
import java.time.Instant
import java.time.ZoneId

/*
 * The figures, columns and rows of Compare companies (CompareNamesScreen), pure and unit-tested (CompareModelTest).
 */

// ---- Figures from a report's history rows (shared with What changed)

/**
 * One figure and, when it is missing, why (2.4): "Not reported" (the company does not give it), "Does not apply" (a margin
 * on no sales, growth from zero) or "Not available yet" (a gap on our side, such as no prior year on record).
 * [recounted]: missing because the company has counted its sales anew, so the two numbers behind it do not fit together.
 */
@Immutable
internal data class Figure(val value: Double?, val missing: Missing = Missing.NotDisclosed, val recounted: Boolean = false) {
    companion object {
        val NotComputed = Figure(null, Missing.NotComputed)
        val NotMeaningful = Figure(null, Missing.NotMeaningful)
        val Recounted = Figure(null, Missing.NotComputed, recounted = true)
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
    /** Which way the sales are counted ([FinancialHistoryRowView.recountedSince]). */
    val recountedSince: Int = 0,
)

private fun FinancialHistoryRowView.key(): FilingKey =
    FilingKey(fiscalYear, if (periodType.equals("quarterly", ignoreCase = true) || periodType.startsWith("q", ignoreCase = true)) fiscalQuarter else null)

/**
 * The figures of [key] in [rows] (each report's own history), or of the latest annual row when [key] is null.
 * Growth and share change compare with the same period a year earlier (the same quarter for a 10-Q). A number that Thesis
 * took out ([FinancialHistoryRowView.leftOut]) is a gap on our side; "Not reported" is one the company does not give.
 * [gapsAreOurs]: every empty number is a gap on our side. A quarter is worked out from reports, and stays empty when they do
 * not fit together.
 */
internal fun figuresFor(
    rows: List<FinancialHistoryRowView>,
    key: FilingKey? = null,
    gapsAreOurs: Boolean = false,
): PeriodFigures? {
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
    fun given(value: Double?, vararg fields: String): Figure =
        if (value == null && (gapsAreOurs || fields.any { it in row.leftOut })) Figure.NotComputed else Figure(value)
    val sales = given(revenue, "revenue")
    val shares = given(row.sharesOutstanding, "shares_outstanding")
    val profit = given(row.netIncome, "net_income")
    val cashFlow = given(row.freeCashFlow, "free_cash_flow", "operating_cash_flow", "capex")
    val cash = given(row.cashAndEquivalents, "cash", "short_term_investments")
    val debt = given(row.debtTotal, "debt_total")
    fun ratio(nowFigure: Figure, before: Double?): Figure = when {
        nowFigure.value == null -> nowFigure
        before == null -> Figure.NotComputed
        before <= 0.0 -> Figure.NotMeaningful
        else -> Figure((nowFigure.value / before - 1.0) * 100.0)
    }
    fun share(part: Figure): Figure = when {
        part.value == null -> part
        revenue == null -> sales
        revenue <= 0.0 -> Figure.NotMeaningful
        // The profit and the cash flow are still those of the whole company.
        rows.isRecounted(row) -> Figure.Recounted
        else -> Figure(part.value / revenue * 100.0)
    }
    // The company's own margin; on no sales there is none to report.
    fun margin(own: Double?, profitField: String): Figure =
        if (own == null && revenue != null && revenue <= 0.0) Figure.NotMeaningful else given(own?.times(scale), profitField, "revenue")
    return PeriodFigures(
        key = k,
        revenue = sales,
        revenueGrowthPct = if (sales.value != null && prior != null && !row.countsLike(prior)) Figure.Recounted else ratio(sales, prior?.revenue),
        grossMarginPct = margin(row.grossMargin, "gross_profit"),
        operatingMarginPct = margin(row.operatingMargin, "operating_income"),
        freeCashFlow = cashFlow,
        fcfMarginPct = share(cashFlow),
        netCash = if (cash.value != null && debt.value != null) Figure(cash.value - debt.value) else if (cash.value == null) cash else debt,
        shares = shares,
        sharesChangePct = ratio(shares, prior?.sharesOutstanding),
        eps = when {
            profit.value == null -> profit
            shares.value == null -> shares
            shares.value <= 0.0 -> Figure.NotMeaningful
            else -> Figure(profit.value / shares.value)
        },
        netIncome = profit,
        netMarginPct = share(profit),
        cash = cash,
        debt = debt,
        recountedSince = row.recountedSince,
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

/** One column: a company in one period ([pick]), its figures there, or none when they are not known. */
@Immutable
internal data class CompareNameColumn(
    val pick: ComparePick,
    val company: String?,
    val figures: PeriodFigures?,
    val discipline: DisciplineScore?,
    val reportAt: Instant?,
    /** The company has a Deep Dive, on this period or another. */
    val hasReport: Boolean,
    val subject: Boolean,
    /**
     * Its figures could not be loaded ([CompareNamesState.errors], or [CompanyFactsView.quartersUnread]): the header says so
     * and offers "Try again".
     */
    val loadFailed: Boolean = false,
    /** The Deep Dive on exactly this period (its source sheet's "Open the AAPL 2025 Deep Dive"). */
    val reportId: String? = null,
    /** The company's own report at the SEC, when the figures come from there. */
    val filingUrl: String? = null,
    /** What the company gave the SEC was read, so a column without figures is a company without any. */
    val filingsRead: Boolean = false,
    /** The currency the company reports in. */
    val currency: String = USD,
    /** First and last day of the period and the day its report was filed (ISO dates), when known. */
    val start: String? = null,
    val end: String? = null,
    val filed: String? = null,
    /** The company over the column: "Apple" while there is room for names, else the ticker ([withNames]). */
    val name: String = pick.ticker,
    /** The column in a sentence: [name], with the period when the company stands in the table more than once. */
    val title: String = name,
) {
    val ticker: String get() = pick.ticker
    val key: String get() = pick.key
    /** "2025", "Q2 2026"; null while the newest period is not known. */
    val period: String? get() = figures?.key?.let(::periodName) ?: pick.period?.let(PeriodCopy::name)
}

/** "2025" / "Q2 2026": the one way the app names a period. */
internal fun periodName(key: FilingKey): String = PeriodCopy.name(key.label)

private val FilingKey.label: String get() = ReportPeriod(fiscalYear, quarter).label

private const val USD = "USD"

/** The one currency every column with figures reports in; null when they differ, so no sum across them is honest. */
internal fun commonCurrency(columns: List<CompareNameColumn>): String? =
    columns.filter { it.figures != null }.map { it.currency }.distinct().let { if (it.size <= 1) it.firstOrNull() ?: USD else null }

internal val NameMetric.isMoney: Boolean
    get() = when (this) {
        NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount, NameMetric.Eps, NameMetric.NetCash, NameMetric.Cash,
        NameMetric.Debt -> true
        else -> false
    }

/** The median of [metric] across [columns]; null for money in different currencies. */
private fun medianOf(columns: List<CompareNameColumn>, metric: NameMetric): Double? =
    if (metric.isMoney && commonCurrency(columns) == null) null else median(columns.mapNotNull { metricValue(it, metric) })

/** The table holds quarters, not years. */
internal fun isQuarterly(state: CompareNamesState): Boolean = picksOf(state).firstOrNull()?.quarterly == true

private fun picksOf(state: CompareNamesState): List<ComparePick> = ComparePick.list(state.tickers, max = Int.MAX_VALUE)

/**
 * The rows of one company, years or quarters, oldest first: what it gave the SEC, so every column is counted the same way.
 * Only when nothing could be read there (offline), the years its newest Deep Dive holds, and then for every company.
 */
internal fun compareRows(state: CompareNamesState, ticker: String, quarterly: Boolean): List<FinancialHistoryRowView> {
    val company = state.companies[ticker]
    return when {
        quarterly -> company?.quarterHistory.orEmpty()
        fromReports(state) -> state.summaries[ticker]?.annualHistory.orEmpty()
        else -> company?.history.orEmpty()
    }
}

private fun fromReports(state: CompareNamesState): Boolean = state.companies.isEmpty()

private val AnnualForms = setOf("10-K", "20-F", "40-F")
private val QuarterForms = setOf("10-Q")

/**
 * Where the figures of [row] can be checked: the report filed on its day. The SEC can take a report in the evening, or on a
 * Friday, and date it the next working day. The day is not always known: the [newest] year then takes the newest one.
 */
private fun CompanyFactsView.filingUrlOf(row: FinancialHistoryRowView, newest: Boolean): String? {
    val forms = if (row.fiscalQuarter == null || row.fiscalQuarter == 4) AnnualForms else QuarterForms
    val reports = filings.filter { it.form in forms }
    val filed = parseDay(row.filed) ?: return reports.firstOrNull()?.takeIf { newest && row.fiscalQuarter == null }?.url
    return reports.firstOrNull { f -> parseDay(f.acceptedAt)?.let { it in filed.minusDays(4)..filed.plusDays(1) } == true }?.url
}

/**
 * The names the table holds: the first [CompareTableModel.MAX_COLUMNS] (the kit table takes no more). Nothing
 * upstream caps a selection or a deep link yet (HANDOFF-E), so the screen does, and names the rest ([leftOutNames]).
 */
internal fun tablePicks(state: CompareNamesState): List<ComparePick> = picksOf(state).take(CompareTableModel.MAX_COLUMNS)

/** The names past the table's [CompareTableModel.MAX_COLUMNS], said in a caption under it. */
internal fun leftOutNames(state: CompareNamesState): List<String> =
    picksOf(state).drop(CompareTableModel.MAX_COLUMNS).map { PeriodCopy.named(it.ticker, it.period) }

/**
 * Columns for [state]: the subject (the first pick) first, then the others with figures in their order, then the ones
 * without any, so the figures come before the gaps on a phone. At most [CompareTableModel.MAX_COLUMNS] ([tablePicks]).
 * [disciplines] are the scores by column key: only a Deep Dive on exactly that year has one.
 */
internal fun compareNameColumns(
    state: CompareNamesState,
    disciplines: Map<String, ValueDisciplineView?>,
): List<CompareNameColumn> = tablePicks(state).mapIndexed { i, pick ->
    val t = pick.ticker
    val summary = state.summaries[t]
    val company = state.companies[t]
    val rows = compareRows(state, t, pick.quarterly)
    val row = if (pick.period == null) rows.maxByOrNull { rankOf(it) } else rows.firstOrNull { it.period == pick.period }
    val figures = row?.let { figuresFor(rows, FilingKey(it.fiscalYear, it.fiscalQuarter), gapsAreOurs = pick.quarterly) }
    val unread = pick.quarterly && company?.quartersUnread == true
    val ownRows = fromReports(state) && figures != null
    val dive = state.dives[pick.key] ?: summary.takeIf { ownRows && it?.filingPeriod == row?.period }
    CompareNameColumn(
        pick = pick,
        company = company?.companyName ?: summary?.companyName,
        figures = figures,
        discipline = disciplines[pick.key]?.takeIf { !pick.quarterly }
            ?.let { DisciplineScore(it.score, it.availableSignals.takeIf { n -> n > 0 } ?: it.maxScore) },
        reportAt = parseInstant(dive?.generatedAt),
        hasReport = summary != null || dive != null || t in state.withDeepDive,
        subject = i == 0,
        loadFailed = figures == null && (unread || company == null && t in state.errors),
        reportId = dive?.reportId,
        filingUrl = row?.let { company?.filingUrlOf(it, newest = it === rows.last()) },
        filingsRead = company != null && !unread,
        currency = (if (pick.quarterly) company?.quarterHistoryCurrency else company?.historyCurrency) ?: USD,
        start = row?.periodStart,
        end = row?.periodEnd,
        filed = row?.filed,
    )
}
    // "The newest" and its own label can both be asked for: one column.
    .distinctBy { c -> c.figures?.let { c.ticker to it.key } ?: c.key }
    .withIndex().sortedBy { (i, c) -> if (i == 0) 0 else if (c.figures != null) 1 else 2 }.map { it.value }
    .let(::withNames)

private fun rankOf(row: FinancialHistoryRowView): Int = ReportPeriod(row.fiscalYear, row.fiscalQuarter).rank

/** Up to this many columns, names this short fit over the figures on a phone; else every column shows its ticker. */
private const val NAMED_COLUMNS = 3
private const val NAME_LENGTH = 9

private fun withNames(columns: List<CompareNameColumn>): List<CompareNameColumn> {
    val short = columns.map { CompanyCopy.shortName(it.company, it.ticker) }
    val named = columns.size <= NAMED_COLUMNS && columns.all { it.company != null } && short.all { it.length <= NAME_LENGTH }
    return columns.mapIndexed { i, c ->
        val name = if (named) short[i] else c.ticker
        val once = columns.count { it.ticker == c.ticker } == 1
        c.copy(name = name, title = if (once) name else PeriodCopy.named(name, c.period))
    }
}

/** The columns in a sentence, in the order they were picked. */
internal fun compareTitles(state: CompareNamesState, columns: List<CompareNameColumn>): List<String> =
    picksOf(state).mapNotNull { pick -> columns.firstOrNull { it.key == pick.key }?.title } + leftOutNames(state)

/** A median compares companies with each other: with one company in the table twice there is none. */
internal fun hasMedian(columns: List<CompareNameColumn>): Boolean = columns.map { it.ticker }.distinct().size == columns.size

/**
 * Which months each column covers, when the companies' years or quarters do not run together: Apple's 2025 ends in
 * September, Microsoft's in June. Null when they do.
 */
internal fun monthsNote(columns: List<CompareNameColumn>): String? {
    val known = columns.filter { it.figures != null && it.end != null }
    val shifts = known.mapNotNull { c ->
        val key = c.figures!!.key
        // A period can end some days into the next month.
        val end = parseDay(c.end)?.minusDays(14) ?: return@mapNotNull null
        end.year * 12 + end.monthValue - (key.fiscalYear * 12 + (key.quarter ?: 4) * 3)
    }
    if (shifts.distinct().size < 2) return null
    val byMonths = known.mapNotNull { c ->
        val length = if (c.figures!!.key.annual) 12L else 3L
        val start = c.start ?: parseDay(c.end)?.plusDays(1)?.minusMonths(length)?.toString()
        PeriodCopy.months(start, c.end)?.let { it to c.title }
    }.groupBy({ it.first }, { it.second })
    return byMonths.keys.singleOrNull()?.let(ResearchCopy::sameMonths) ?: ResearchCopy.differentMonths(byMonths)
}

/**
 * Under the table: the columns where a [chosen] number is missing because the company has counted its sales anew since, and
 * which numbers, and the periods whose sales are counted in different ways; one line per company. Empty when there are none.
 */
internal fun recountNotes(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): List<String> =
    columns.groupBy { it.ticker }.values.mapNotNull { own ->
        val gone = own.associateWith { c -> chosen.filter { figureOf(c, it)?.recounted == true } }.filterValues { it.isNotEmpty() }
        val counted = if (chosen.all { it.isBalance }) emptyList() else own.filter { it.figures?.revenue?.value != null }
        val (newer, older) = counted.partition { c -> counted.none { it.figures!!.recountedSince < c.figures!!.recountedSince } }
        if (gone.isEmpty() && older.isEmpty()) return@mapNotNull null
        ResearchCopy.recounted(
            company = own.first().name,
            periods = gone.keys.mapNotNull { it.period },
            numbers = gone.values.flatten().distinct().sorted().map(::metricLabel),
            older = older.mapNotNull { it.period },
            newer = newer.mapNotNull { it.period },
        )
    }

/** The value [metric] sorts and medians on (discipline as its ratio). */
internal fun metricValue(column: CompareNameColumn, metric: NameMetric): Double? {
    val value = if (metric == NameMetric.Discipline) column.discipline?.ratio else figureOf(column, metric)?.value
    return value?.takeIf { it.isFinite() }
}

private fun figureOf(column: CompareNameColumn, metric: NameMetric): Figure? = column.figures?.figure(metric)

/** The figure of [metric] in one period; null for value discipline, which only a Deep Dive has. */
internal fun PeriodFigures.figure(metric: NameMetric): Figure? = when (metric) {
    NameMetric.Revenue -> revenue
    NameMetric.Growth -> revenueGrowthPct
    NameMetric.Gross -> grossMarginPct
    NameMetric.Operating -> operatingMarginPct
    NameMetric.NetMargin -> netMarginPct
    NameMetric.Fcf -> fcfMarginPct
    NameMetric.NetIncome -> netIncome
    NameMetric.FcfAmount -> freeCashFlow
    NameMetric.Eps -> eps
    NameMetric.NetCash -> netCash
    NameMetric.Cash -> cash
    NameMetric.Debt -> debt
    NameMetric.Shares -> sharesChangePct
    NameMetric.Discipline -> null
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

/** A column's period header: "2025", "Q2 2026"; what is missing otherwise. */
private fun columnPeriod(column: CompareNameColumn): String = when {
    column.loadFailed -> ResearchCopy.COLUMN_LOAD_FAILED
    else -> column.period ?: Fmt.missing(noFigures(column))
}

private fun formOf(column: CompareNameColumn): String? {
    val key = column.figures?.key
    return when {
        key == null && !column.hasReport -> null
        // The SEC figures name no form, and a 20-F or 40-F filer's annual report is not a 10-K (2.4): say what it is.
        // A fourth quarter has no report of its own: it is worked out from the yearly one.
        if (key == null) !column.pick.quarterly else key.annual || key.quarter == 4 -> ResearchCopy.FORM_ANNUAL
        else -> ResearchCopy.FORM_QUARTERLY
    }
}

/**
 * "Yearly report, filed 31 Oct 2025", or "Yearly report · Deep Dive of 12 Nov" when the figures come from there, for "Copy
 * as table". The table's header leaves it out, so four columns stay as narrow as their figures on a phone.
 */
private fun filingLine(column: CompareNameColumn, fmt: Fmt, zone: ZoneId): String? {
    val form = formOf(column)?.let { if (column.currency == USD) it else "$it, ${column.currency}" } ?: return null
    parseDay(column.filed)?.let { return ResearchCopy.formFiled(form, Fmt.dateWithYear(it)) }
    val at = column.reportAt?.takeIf { !column.filingsRead } ?: return form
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
): CompareTableModel {
    val median = hasMedian(columns)
    return CompareTableModel(
        columns = columns.map { c ->
            CompareColumn(
                // Two header lines in one cell until the kit grows a title line (HANDOFF-E, WP-K).
                period = "${c.name}\n${columnPeriod(c)}",
                action = KitCopy.TRY_AGAIN.takeIf { c.loadFailed },
                // No form line: the period already says which report it is, and the header stays one line shorter on a phone. The form is in Copy as table and the source sheet.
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
                delta = if (!median) null else if (m == NameMetric.Discipline) disciplineMedianText(columns) else formatMetric(m, med, Missing.NotMeaningful, commonCurrency(columns) ?: USD),
            )
        },
        labelHeader = compareLabelHeader(columns),
        deltaHeader = ResearchCopy.MEDIAN.takeIf { median },
        missingDelta = Fmt.NA,
        // The median column sits on surface2, as 5.26's median row would, so it does not read as one more name.
        deltaIsMedian = true,
    )
}

/** "Latest year" while every column is on its newest one, else what the columns are. */
private fun compareLabelHeader(columns: List<CompareNameColumn>): String {
    val quarterly = columns.any { it.pick.quarterly }
    val newest = columns.all { it.pick.period == null }
    return when {
        quarterly -> if (newest) ResearchCopy.LATEST_QUARTER else PeriodCopy.QUARTER
        else -> if (newest) ResearchCopy.LATEST_FY else PeriodCopy.YEAR
    }
}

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
    fun median(text: String) = if (hasMedian(columns)) listOf(text) else emptyList()
    lines += listOf(ResearchCopy.METRIC) + columns.map { it.name } + median(ResearchCopy.MEDIAN)
    lines += listOf(ResearchCopy.PERIOD) + columns.map { columnPeriod(it) } + median("")
    lines += listOf(ResearchCopy.FILING) + columns.map { cell(filingLine(it, fmt, zone)) } + median("")
    shownMetrics(columns, chosen).forEach { m ->
        val med = medianOf(columns, m)
        lines += listOf(metricTsvLabel(m, commonCurrency(columns))) + columns.map { metricRaw(m, metricValue(it, m)) } + median(metricRaw(m, med))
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
 * currencies ranks nobody, and neither does revenue that is ahead of a period of its own company counted another way.
 */
internal fun compareNamesHeadline(columns: List<CompareNameColumn>, chosen: List<NameMetric> = NameMetric.Usual): String? {
    val metric = headlineMetric(columns, chosen) ?: return null
    if (metric.isMoney && commonCurrency(columns) == null) return null
    val ranked = columns.filter { metricValue(it, metric) != null }
    val first = ranked.maxBy { metricValue(it, metric)!! }
    return if (metric == NameMetric.Operating) {
        ResearchCopy.widestMarginHeadline(first.title, ranked.size, columns.size)
    } else {
        val count = first.figures?.recountedSince
        if (ranked.any { it.ticker == first.ticker && it.figures?.recountedSince != count }) return null
        ResearchCopy.largestRevenueHeadline(first.title, ranked.size, columns.size)
    }
}

/** What a row measures, in one sentence: the source sheet, and the row's line where the person picks the rows. */
internal fun metricDefinition(metric: NameMetric, quarterly: Boolean = false): String = when (metric) {
    NameMetric.Revenue -> if (quarterly) ResearchCopy.DEF_REVENUE_QUARTER else ResearchCopy.DEF_REVENUE
    NameMetric.Growth -> if (quarterly) ResearchCopy.DEF_GROWTH_QUARTER else ResearchCopy.DEF_GROWTH
    NameMetric.Gross -> ResearchCopy.DEF_GROSS
    NameMetric.Operating -> ResearchCopy.DEF_OPERATING
    NameMetric.NetMargin -> ResearchCopy.DEF_NET_MARGIN
    NameMetric.Fcf -> ResearchCopy.DEF_FCF
    NameMetric.NetIncome -> ResearchCopy.DEF_NET_INCOME
    NameMetric.FcfAmount -> ResearchCopy.DEF_FCF_AMOUNT
    NameMetric.Eps -> ResearchCopy.DEF_EPS
    NameMetric.NetCash -> if (quarterly) ResearchCopy.DEF_NET_CASH_QUARTER else ResearchCopy.DEF_NET_CASH
    NameMetric.Cash -> if (quarterly) ResearchCopy.DEF_CASH_QUARTER else ResearchCopy.DEF_CASH
    NameMetric.Debt -> if (quarterly) ResearchCopy.DEF_DEBT_QUARTER else ResearchCopy.DEF_DEBT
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
    /** Opens the column's report; with it the sheet ends on "Open the AAPL 2025 report" (#47). */
    onOpenReport: ((reportId: String, ticker: String) -> Unit)? = null,
): SourceInfo {
    val period = column.period
    val quarterly = column.pick.quarterly
    val derivation = if (figureOf(column, metric)?.recounted == true) ResearchCopy.RECOUNTED_WHY else when (metric) {
        NameMetric.Growth -> if (quarterly) ResearchCopy.DERIVE_GROWTH_QUARTER else ResearchCopy.DERIVE_GROWTH
        NameMetric.NetMargin -> ResearchCopy.DERIVE_NET_MARGIN
        NameMetric.Fcf -> ResearchCopy.DERIVE_FCF
        NameMetric.Eps -> ResearchCopy.DERIVE_EPS
        NameMetric.NetCash -> ResearchCopy.DERIVE_NET_CASH
        NameMetric.Shares -> ResearchCopy.DERIVE_SHARES
        NameMetric.Discipline -> ResearchCopy.DERIVE_DISCIPLINE
        // No company reports its fourth quarter on its own.
        NameMetric.Revenue, NameMetric.NetIncome, NameMetric.FcfAmount -> ResearchCopy.DERIVE_FOURTH_QUARTER.takeIf { column.figures?.key?.quarter == 4 }
        else -> null
    }
    return SourceInfo(
        metric = listOfNotNull("${column.ticker} ${metricLabel(metric).replaceFirstChar { it.lowercase() }}", period).joinToString(", "),
        definition = metricDefinition(metric, quarterly),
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
            column.filingUrl?.let { url -> onOpenFiling?.let { open -> SourceLink(ResearchCopy.openFiling(formOf(column)), { open(url) }) } },
        ),
    )
}
