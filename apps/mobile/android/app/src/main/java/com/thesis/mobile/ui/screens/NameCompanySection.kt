package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.CompanyFilingView
import com.thesis.mobile.model.CompanyKeyNumbersView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.CompanyQuarterView
import com.thesis.mobile.model.CompanyYearView
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.CompareColumn
import com.thesis.mobile.ui.components.CompareRow
import com.thesis.mobile.ui.components.CompareTable
import com.thesis.mobile.ui.components.CompareTableModel
import com.thesis.mobile.ui.components.KpiGrid
import com.thesis.mobile.ui.components.KpiSpec
import com.thesis.mobile.ui.components.RowPosition
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SkeletonKpiGrid
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.rowGroupSegment
import com.thesis.mobile.ui.copy.CompanyCopy
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.ScoreCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.abs

/*
 * What Name shows for any company, straight from the SEC: key numbers (until a Deep Dive brings its own "From the
 * filings") and the latest filings. The pure helpers come first so the unit tests cover them without Compose.
 */

/** Growth as a fraction (0.10 = 10%); null when a value is missing or the base is not positive (no honest percent). */
internal fun growthOf(now: Double?, before: Double?): Double? =
    if (now == null || before == null || before <= 0.0) null else now / before - 1.0

private fun CompanyYearView.operatingMarginPct(): Double? =
    if (operatingIncome == null || revenue == null || revenue <= 0.0) null else operatingIncome / revenue * 100.0

private fun toneOf(change: Double?, epsilon: Double): Tone = when {
    change == null || abs(change) < epsilon -> Tone.Neutral
    change > 0 -> Tone.Favourable
    else -> Tone.Unfavourable
}

/** The year [latest] is compared with: the fiscal year right before it, never an older one across a gap. */
internal fun priorYear(numbers: CompanyKeyNumbersView, latest: CompanyYearView): CompanyYearView? =
    numbers.years.firstOrNull { it.fiscalYear == latest.fiscalYear - 1 }

/** One tile and the sheet behind it. */
internal fun companyKpis(numbers: CompanyKeyNumbersView, date: (LocalDate) -> String): List<Pair<KpiSpec, SourceInfo>> {
    val now = numbers.years.lastOrNull() ?: return emptyList()
    val before = priorYear(numbers, now)
    val period = CompanyCopy.fiscalYear(now.fiscalYear)
    val prior = before?.let { CompanyCopy.fiscalYear(it.fiscalYear) }
    val yearEnd = parseDay(now.periodEnd)?.let { CompanyCopy.yearTo(date(it)) }
    fun money(v: Double?) = Fmt.money(v, numbers.currency)
    fun source(metric: String, definition: String, derivation: String?, inputs: List<Pair<String, String>>) = SourceInfo(
        metric = metric,
        definition = definition,
        form = CompanyCopy.SOURCE,
        period = listOfNotNull(period, yearEnd).joinToString(" · "),
        derivation = derivation,
        inputs = inputs,
    )
    fun both(label: String, value: (CompanyYearView) -> Double?): List<Pair<String, String>> = listOfNotNull(
        "$label, $period" to money(value(now)),
        before?.let { "$label, $prior" to money(value(it)) },
    )
    fun amount(label: String, definition: String, value: (CompanyYearView) -> Double?) = KpiSpec(
        label = NamesCopy.labelFor(label, period),
        value = money(value(now)),
        reference = before?.let(value)?.let { NamesCopy.priorValue(money(it), prior.orEmpty()) },
    ) to source(label, definition, null, both(label, value))

    val growth = growthOf(now.revenue, before?.revenue)
    val margin = now.operatingMarginPct()
    val points = before?.operatingMarginPct()?.let { b -> margin?.minus(b) }
    return listOf(
        amount(NamesCopy.LABEL_REVENUE, ScoreCopy.REVENUE_DEFINITION) { it.revenue },
        KpiSpec(
            label = NamesCopy.labelFor(NamesCopy.LABEL_GROWTH, period),
            value = if (growth == null) missingChange(now.revenue, before?.revenue) else Fmt.signedPct(growth * 100.0),
            deltaTone = toneOf(growth, 0.0005),
            reference = prior?.takeIf { growth != null }?.let { NamesCopy.vs(it) },
        ) to source(
            NamesCopy.LABEL_GROWTH, ScoreCopy.GROWTH_DEFINITION, ScoreCopy.GROWTH_DERIVATION,
            both(NamesCopy.LABEL_REVENUE) { it.revenue },
        ),
        amount(NamesCopy.LABEL_NET_INCOME, CompanyCopy.NET_INCOME_DEFINITION) { it.netIncome },
        KpiSpec(
            label = NamesCopy.labelFor(NamesCopy.LABEL_OPERATING, period),
            value = Fmt.pct(margin),
            delta = points?.let { Fmt.marginPoints(it) },
            deltaTone = toneOf(points, 0.005),
            reference = prior?.takeIf { points != null }?.let { NamesCopy.vs(it) },
        ) to source(
            NamesCopy.LABEL_OPERATING, ScoreCopy.OPERATING_DEFINITION, ScoreCopy.OPERATING_DERIVATION,
            listOf(
                "Operating profit, $period" to money(now.operatingIncome),
                "${NamesCopy.LABEL_REVENUE}, $period" to money(now.revenue),
            ),
        ),
        amount(NamesCopy.LABEL_FCF_ABS, CompanyCopy.FCF_DEFINITION) { it.freeCashFlow },
        amount(CompanyCopy.CASH, CompanyCopy.CASH_DEFINITION) { it.cash },
    )
}

/** The years as a table, newest first (CompareTable takes [TABLE_YEARS] columns). */
internal fun companyTable(numbers: CompanyKeyNumbersView): CompareTableModel {
    val years = numbers.years.takeLast(TABLE_YEARS).reversed()
    fun row(label: String, value: (CompanyYearView) -> String) = CompareRow(label, years.map(value))
    fun money(v: Double?) = Fmt.money(v, numbers.currency)
    return CompareTableModel(
        columns = years.mapIndexed { i, y -> CompareColumn(CompanyCopy.fiscalYear(y.fiscalYear), subject = i == 0) },
        rows = listOf(
            row(NamesCopy.LABEL_REVENUE) { money(it.revenue) },
            row(NamesCopy.LABEL_NET_INCOME) { money(it.netIncome) },
            row(NamesCopy.LABEL_OPERATING) { Fmt.pct(it.operatingMarginPct()) },
            row(NamesCopy.LABEL_FCF_ABS) { money(it.freeCashFlow) },
            row(CompanyCopy.CASH) { money(it.cash) },
            row(CompanyCopy.EPS) { money(it.epsDiluted) },
        ),
        labelHeader = NamesCopy.TABLE_METRIC,
    )
}

/** The latest quarter in one sentence; null when the filing gave neither sales nor profit. */
internal fun quarterLine(quarter: CompanyQuarterView, currency: String, date: (LocalDate) -> String): String? {
    val end = parseDay(quarter.periodEnd)?.let(date) ?: return null
    val change = growthOf(quarter.revenue, quarter.revenueYearAgo)
    return CompanyCopy.quarter(
        end = end,
        revenue = quarter.revenue?.let { Fmt.money(it, currency) },
        change = change?.let { Fmt.pct(abs(it) * 100.0, 1) },
        up = change?.let { it >= 0 },
        netIncome = quarter.netIncome?.let { Fmt.money(it, currency) },
    )
}

/** True when [CompanyNumbersSection] has something to say, so its caller leaves the gap above it only then. */
internal fun showsCompanyNumbers(facts: CompanyFactsView?, load: CompanyLoad): Boolean =
    facts != null || load != CompanyLoad.Idle

/** Key numbers of a company without a Deep Dive, or why there are none. */
@Composable
internal fun CompanyNumbersSection(
    facts: CompanyFactsView?,
    load: CompanyLoad,
    onSource: (SourceInfo) -> Unit,
    onRetry: () -> Unit,
) {
    val fmt = LocalFmt.current
    val numbers = facts?.keyNumbers
    if (numbers == null) {
        if (facts == null && load == CompanyLoad.Loading) {
            SkeletonKpiGrid(cells = 4)
            return
        }
        val retry = facts == null || facts.secUnavailable
        SectionHeader(
            kicker = CompanyCopy.NUMBERS_KICKER,
            headline = if (retry) CompanyCopy.NOT_LOADED else CompanyCopy.NONE,
            deck = when {
                facts == null -> CompanyCopy.NOT_LOADED_HOW
                facts.secUnavailable -> CompanyCopy.SEC_DOWN_EMPTY
                facts.filings.isEmpty() -> CompanyCopy.NOTHING_YET
                else -> CompanyCopy.NO_NUMBERS
            },
        )
        if (retry) TextAction(CompanyCopy.TRY_AGAIN, onRetry)
        return
    }
    val p = LocalThesisPalette.current
    val latest = numbers.years.lastOrNull()
    val growth = latest?.let { growthOf(it.revenue, priorYear(numbers, it)?.revenue) }
    val quarter = remember(numbers, fmt) { numbers.quarter?.let { quarterLine(it, numbers.currency, fmt::shortDate) } }
    SectionHeader(
        kicker = CompanyCopy.NUMBERS_KICKER,
        headline = if (latest == null) CompanyCopy.QUARTER_ONLY else latest.let {
            CompanyCopy.headline(
                period = CompanyCopy.fiscalYear(it.fiscalYear),
                revenue = it.revenue?.let { v -> Fmt.money(v, numbers.currency) },
                growth = growth?.let { g -> Fmt.pct(abs(g) * 100.0, 1) },
                grew = growth?.let { g -> g >= 0 },
            )
        },
        deck = CompanyCopy.NUMBERS_DECK,
    )
    if (quarter != null) {
        Spacer(Modifier.height(ThesisSpace.m))
        Text(quarter, style = ThesisType.body, color = p.ink)
    }
    val tiles = remember(numbers, fmt) { companyKpis(numbers, fmt::shortDate) }
    if (tiles.isNotEmpty()) {
        Spacer(Modifier.height(ThesisSpace.l))
        KpiGrid(items = tiles.map { it.first }, featured = true, onItemClick = { onSource(tiles[it].second) })
    }
    if (numbers.years.size >= 2) {
        var showYears by rememberSaveable { mutableStateOf(false) }
        Spacer(Modifier.height(ThesisSpace.s))
        TextAction(if (showYears) NamesCopy.HIDE_YEARS else CompanyCopy.showYears(minOf(numbers.years.size, TABLE_YEARS)), { showYears = !showYears })
        if (showYears) {
            Spacer(Modifier.height(ThesisSpace.s))
            CompareTable(remember(numbers) { companyTable(numbers) })
        }
    }
    if (facts.secUnavailable) {
        Spacer(Modifier.height(ThesisSpace.s))
        Text(CompanyCopy.SEC_DOWN, style = ThesisType.caption, color = p.muted)
    }
}

/** How many filings show before "Show all". */
internal const val FILINGS_SHOWN = 5

/** The company's newest filings; each row opens the document on sec.gov. */
@Composable
internal fun CompanyFilingsSection(filings: List<CompanyFilingView>, zone: ZoneId) {
    val fmt = LocalFmt.current
    val uriHandler = LocalUriHandler.current
    var all by rememberSaveable { mutableStateOf(false) }
    fun day(filing: CompanyFilingView): String? =
        parseMs(filing.acceptedAt)?.let { fmt.shortDate(Instant.ofEpochMilli(it).atZone(zone).toLocalDate()) }
    val latest = filings.first()
    SectionHeader(
        kicker = CompanyCopy.FILINGS_KICKER,
        headline = CompanyCopy.filingsHeadline(latest.form, day(latest)),
        deck = CompanyCopy.FILINGS_DECK,
    )
    Spacer(Modifier.height(ThesisSpace.l))
    val shown = if (all) filings else filings.take(FILINGS_SHOWN)
    Column {
        shown.forEachIndexed { i, filing ->
            ActionRow(
                icon = null,
                title = CompanyCopy.filingTitle(filing.title),
                caption = day(filing),
                external = true,
                // A phone without a browser has nothing to open it with; the row then does nothing.
                onClick = { runCatching { uriHandler.openUri(filing.url) } },
                modifier = Modifier.rowGroupSegment(RowPosition.of(i, shown.size)),
            )
        }
    }
    if (filings.size > FILINGS_SHOWN) {
        Spacer(Modifier.height(ThesisSpace.xs))
        TextAction(if (all) CompanyCopy.SHOW_FEWER else CompanyCopy.showAll(filings.size), { all = !all })
    }
}
