package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.MonthPriceView
import com.thesis.mobile.model.PriceAgainstProfit
import com.thesis.mobile.ui.charts.kit.ChartHeights
import com.thesis.mobile.ui.charts.kit.ChartSeries
import com.thesis.mobile.ui.charts.kit.LineChart
import com.thesis.mobile.ui.charts.kit.LineChartData
import com.thesis.mobile.ui.charts.kit.LineChartReadout
import com.thesis.mobile.ui.charts.kit.rememberLineChartState
import com.thesis.mobile.ui.components.CardFooter
import com.thesis.mobile.ui.components.KpiGrid
import com.thesis.mobile.ui.components.KpiSpec
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.SourceInfo
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.copy.PriceCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

private val PRICE_YEARS = listOf(1, 5, 10)
private val MonthYear = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH)
private val ShortMonthYear = DateTimeFormatter.ofPattern("MMM yy", Locale.ENGLISH)
private val Year = DateTimeFormatter.ofPattern("yyyy", Locale.ENGLISH)

/** A stretch of time the chart can show; [years] null is all there is. */
internal data class PriceSpan(val years: Int?, val points: List<MonthPriceView>) {
    val label: String get() = years?.let(PriceCopy::yearsLabel) ?: PriceCopy.ALL
}

/** 1, 5 and 10 years where there are prices from then, and "All" for a company whose prices start in between. */
internal fun priceSpans(prices: CompanyPricesView): List<PriceSpan> {
    val spans = PRICE_YEARS.mapNotNull { years -> prices.window(years)?.let { PriceSpan(years, it) } }
    val whole = (spans.lastOrNull()?.points?.size ?: 0) >= prices.points.size
    return if (whole) spans else spans.filterNot { it.years == PRICE_YEARS.last() } + PriceSpan(null, prices.points)
}

internal fun priceHeadline(span: PriceSpan): String {
    val first = span.points.first()
    val change = ((span.points.last().price / first.price - 1) * 100).roundToInt()
    return PriceCopy.headline(change, span.years, first.on.format(MonthYear))
}

private fun dollars(value: Double): String = "\$" + Fmt.number(value, 2)

/** The tiles under the chart and the sheet behind each; empty when the yearly profit is not known. */
internal fun profitTiles(prices: CompanyPricesView): List<Pair<KpiSpec, SourceInfo>> {
    fun tile(label: String, value: PriceAgainstProfit): Pair<KpiSpec, SourceInfo> {
        val source = SourceInfo(
            metric = label,
            definition = PriceCopy.AGAINST_PROFIT_DEFINITION,
            form = PriceCopy.METHOD_SOURCE,
            derivation = PriceCopy.AGAINST_PROFIT_DERIVATION,
        )
        return when (value) {
            PriceAgainstProfit.Loss -> KpiSpec(label, Words.DOES_NOT_APPLY, reference = PriceCopy.LOSS) to source
            is PriceAgainstProfit.Times -> KpiSpec(
                label,
                PriceCopy.times(Fmt.number(value.times, 1)),
                reference = PriceCopy.against(dollars(value.price), dollars(value.eps)),
            ) to source.copy(
                inputs = listOf(PriceCopy.PRICE_INPUT to dollars(value.price), PriceCopy.PROFIT_INPUT to dollars(value.eps)),
            )
        }
    }
    val now = prices.profitNow ?: return emptyList()
    return listOfNotNull(
        tile(PriceCopy.AGAINST_PROFIT, now),
        prices.profitFiveYearsAgo?.let { tile(PriceCopy.FIVE_YEARS_AGO, it) },
    )
}

/** Share price: one price a month, and what it is against the yearly profit. */
@Composable
internal fun CompanyPriceSection(prices: CompanyPricesView, company: String, onSource: (SourceInfo) -> Unit) {
    val fmt = LocalFmt.current
    val p = LocalThesisPalette.current
    val spans = remember(prices) { priceSpans(prices) }
    var years by rememberSaveable(prices.ticker) { mutableIntStateOf(5) }
    // Five years at first; a company without five years of prices shows all it has.
    val span = spans.firstOrNull { (it.years ?: 0) == years } ?: spans.last()
    val lastDay = fmt.shortDate(prices.last.on)
    SectionHeader(kicker = PriceCopy.KICKER, headline = priceHeadline(span), deck = PriceCopy.deck(lastDay))
    Spacer(Modifier.height(ThesisSpace.l))
    val method = SourceInfo(metric = PriceCopy.KICKER, definition = PriceCopy.METHOD, form = PriceCopy.METHOD_SOURCE)
    ThesisCard(footer = CardFooter(source = PriceCopy.SOURCE, actionLabel = PriceCopy.HOW, onAction = { onSource(method) })) {
        val data = remember(span) {
            val label = if ((span.years ?: 10) <= 5 || span.points.size <= 61) ShortMonthYear else Year
            LineChartData(
                listOf(ChartSeries(PriceCopy.KICKER, span.points.map { it.price }, true)),
                span.points.map { it.on.format(label) },
                span.points.map { it.on },
            )
        }
        // A finger's place on one stretch of time means nothing on another.
        key(span.years) {
            val state = rememberLineChartState()
            LineChartReadout(
                data,
                state,
                valueFormat = ::dollars,
                changeFormat = { (if (it > 0) "+" else if (it < 0) "−" else "") + dollars(kotlin.math.abs(it)) },
                nowLabel = PriceCopy.lastPrice(lastDay),
            )
            LineChart(
                data,
                valueFormat = { "\$" + Fmt.number(it, if (prices.last.price < 10) 2 else 0) },
                height = ChartHeights.Compact,
                state = state,
                includeZero = true,
                dataKey = span.years,
            )
        }
        if (spans.size > 1) {
            SegmentedControl(spans.map { it.label }, spans.indexOf(span), { years = spans[it].years ?: 0 })
        }
    }
    val tiles = remember(prices) { profitTiles(prices) }
    if (tiles.isEmpty()) return
    Spacer(Modifier.height(ThesisSpace.m))
    KpiGrid(items = tiles.map { it.first }, onItemClick = { onSource(tiles[it].second) })
    (prices.profitNow as? PriceAgainstProfit.Times)?.let {
        Spacer(Modifier.height(ThesisSpace.s))
        Text(PriceCopy.meaning(dollars(it.times), company), style = ThesisType.caption, color = p.muted)
    }
}
