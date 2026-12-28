package com.thesis.mobile.model

import kotlin.math.pow

/**
 * The DCF calculator's sum: what a company is worth if its yearly cash follows the given path, in today's money.
 * The same method as the Deep Dive's value range (`_lib/reports/deep_dive_v2/dcf.ts`), so equal inputs give equal
 * answers. Rates are percent numbers (9.5 means 9.5%), money and shares whole units.
 */
data class DcfInputs(
    /** The free cash flow of a normal year, before any growth. Below zero has no sensible answer. */
    val startCash: Double,
    val shares: Double,
    /** Cash minus debt; negative when the company owes more than it holds. */
    val netCash: Double,
    /** Growth a year for the first [Dcf.FADE] years; it then moves in a straight line to [terminal] by year ten. */
    val growth: Double,
    val discount: Double = Dcf.DISCOUNT,
    /** Growth a year after year ten, for good. */
    val terminal: Double = Dcf.TERMINAL,
)

/** [total] = [firstYears] + [later] + net cash. */
data class DcfResult(
    /** Cash of years 1 to 10, not discounted. */
    val path: List<Double>,
    /** Years 1 to 10 in today's money. */
    val firstYears: Double,
    /** Everything after year 10 in today's money. */
    val later: Double,
    val total: Double,
    val perShare: Double,
)

object Dcf {
    const val DISCOUNT = 9.5
    const val TERMINAL = 2.5
    const val YEARS = 10
    const val FADE = 5

    /** The careful and the hopeful case sit this many points below and above the company's own growth. */
    const val SPREAD = 4.0

    /** The company's past growth is only taken as a start inside these limits. */
    const val GROWTH_MIN = -5.0
    const val GROWTH_MAX = 15.0

    /** The growth a price can count on is looked for between these two. */
    const val IMPLIED_MIN = -20.0
    const val IMPLIED_MAX = 40.0
    private const val IMPLIED_STEPS = 60

    private fun valid(i: DcfInputs): Boolean =
        listOf(i.startCash, i.shares, i.netCash, i.growth, i.discount, i.terminal).all { it.isFinite() } &&
            i.shares > 0 && i.discount > i.terminal

    fun growthAt(inputs: DcfInputs, year: Int): Double =
        if (year <= FADE) {
            inputs.growth
        } else {
            inputs.growth + (inputs.terminal - inputs.growth) * (year - FADE) / (YEARS - FADE)
        }

    /** Null when the inputs have no answer: no shares, or a discount rate that is not above the long-run growth. */
    fun value(inputs: DcfInputs): DcfResult? {
        if (!valid(inputs)) return null
        val path = ArrayList<Double>(YEARS)
        var cash = inputs.startCash
        var factor = 1.0
        var firstYears = 0.0
        for (year in 1..YEARS) {
            cash *= 1 + growthAt(inputs, year) / 100
            factor *= 1 + inputs.discount / 100
            firstYears += cash / factor
            path += cash
        }
        val later = cash * (1 + inputs.terminal / 100) / ((inputs.discount - inputs.terminal) / 100) / factor
        val total = firstYears + later + inputs.netCash
        return DcfResult(path, firstYears, later, total, total / inputs.shares).takeIf { it.perShare.isFinite() }
    }

    /**
     * The growth a year (first five years) at which the value per share equals [price]: what the price already
     * counts on. Null when no growth between -20% and 40% gives that price.
     */
    fun growthInPrice(inputs: DcfInputs, price: Double): Double? {
        if (!valid(inputs) || inputs.startCash <= 0 || !price.isFinite() || price <= 0) return null
        fun at(growth: Double) = value(inputs.copy(growth = growth))?.perShare
        var low = IMPLIED_MIN
        var high = IMPLIED_MAX
        val bottom = at(low) ?: return null
        val top = at(high) ?: return null
        if (price < bottom || price > top) return null
        repeat(IMPLIED_STEPS) {
            val mid = (low + high) / 2
            if ((at(mid) ?: return null) > price) high = mid else low = mid
        }
        return (low + high) / 2
    }
}

/** The company the calculator is open on: its yearly rows, from what it gave the SEC. */
data class DcfCompany(
    val ticker: String,
    val name: String? = null,
    val rows: List<FinancialHistoryRowView> = emptyList(),
    val currency: String = "USD",
    val isLoading: Boolean = true,
    val error: String? = null,
)

/** What a company's own yearly reports say to start the calculator with. A figure they do not give is null. */
data class DcfStart(
    val fiscalYear: Int,
    /** The average free cash flow of the last three fiscal years; null when one is missing or not above zero. */
    val startCash: Double?,
    /** Whether the free cash flow is on record at all, so the screen can say why [startCash] is missing. */
    val cashOnRecord: Boolean,
    /** The latest year's net profit: a stand-in when the free cash flow gives no start. */
    val netIncome: Double?,
    /** Past growth a year inside [Dcf.GROWTH_MIN]..[Dcf.GROWTH_MAX], one decimal; null when no rate is known. */
    val growth: Double?,
    val shares: Double?,
    val cash: Double?,
    val debt: Double?,
    /** The same past growth as it was, without the limits [growth] is held to. */
    val past: PastGrowth? = null,
)

/** What a company grew a year over its last [years] years: its free cash flow, or its sales when the cash gives no rate. */
data class PastGrowth(val rate: Double, val years: Int, val ofCash: Boolean)

private fun FinancialHistoryRowView.isAnnual(): Boolean =
    !periodType.equals("quarterly", ignoreCase = true) && !periodType.startsWith("q", ignoreCase = true)

/** The start values from [rows] (a company's yearly figures, any order); null without a single fiscal year. */
fun dcfStart(rows: List<FinancialHistoryRowView>): DcfStart? {
    val years = rows.filter { it.isAnnual() }.associateBy { it.fiscalYear }
    val latest = years.keys.maxOrNull() ?: return null
    val last = years.getValue(latest)

    val recent = (latest - 2..latest).map { years[it]?.freeCashFlow }
    val average = recent.filterNotNull().takeIf { it.size == 3 && it.all { v -> v > 0 } }?.average()

    fun yearly(from: Double?, to: Double?, span: Int): Double? =
        if (from == null || to == null || from <= 0 || to <= 0 || span <= 0) null else ((to / from).pow(1.0 / span) - 1) * 100
    // Only years that count the sales as the latest one does: a part that was split off is no shrinking business.
    val alike = years.filterValues { it.countsLike(last) }
    val firstSales = alike.values.filter { it.revenue != null }.minByOrNull { it.fiscalYear }
    val sinceFirst = latest - (firstSales?.fiscalYear ?: latest)
    val past = yearly(alike[latest - 5]?.freeCashFlow, last.freeCashFlow, 5)?.let { PastGrowth(it, 5, ofCash = true) }
        ?: yearly(alike[latest - 5]?.revenue, last.revenue, 5)?.let { PastGrowth(it, 5, ofCash = false) }
        ?: yearly(firstSales?.revenue, last.revenue, sinceFirst)?.let { PastGrowth(it, sinceFirst, ofCash = false) }

    return DcfStart(
        fiscalYear = latest,
        startCash = average,
        cashOnRecord = last.freeCashFlow != null,
        netIncome = last.netIncome,
        growth = past?.rate?.coerceIn(Dcf.GROWTH_MIN, Dcf.GROWTH_MAX)?.let { Math.round(it * 10) / 10.0 },
        shares = last.sharesOutstanding?.takeIf { it > 0 },
        cash = last.cashAndEquivalents,
        debt = last.debtTotal,
        past = past,
    )
}

/** What the person set for one company; null keeps the company's own figure, or the usual rate. */
data class DcfChoice(
    val growth: Double? = null,
    val discount: Double? = null,
    val terminal: Double? = null,
    /** More (+) or fewer (-) shares than today, in percent. */
    val shareChange: Double? = null,
    /** The share price they typed. Only one of [price] and [marketCap] is set. */
    val price: Double? = null,
    /** The price of the whole company they typed. */
    val marketCap: Double? = null,
    val startCash: Double? = null,
    val shares: Double? = null,
    val cash: Double? = null,
    val debt: Double? = null,
) {
    val isEmpty: Boolean get() = this == DcfChoice()
}

/** The calculator for one company: the person's [choice] over the company's own [start]. */
data class DcfCase(val start: DcfStart?, val choice: DcfChoice) {
    val growth: Double get() = choice.growth ?: start?.growth ?: 0.0
    val discount: Double get() = choice.discount ?: Dcf.DISCOUNT
    val terminal: Double get() = choice.terminal ?: Dcf.TERMINAL
    val shareChange: Double get() = choice.shareChange ?: 0.0
    val startCash: Double? get() = choice.startCash ?: start?.startCash
    val cash: Double? get() = choice.cash ?: start?.cash

    /** A debt nobody gave counts as none, and so does the cash. */
    val debt: Double? get() = choice.debt ?: start?.debt
    val netCash: Double get() = (cash ?: 0.0) - (debt ?: 0.0)
    val sharesNow: Double? get() = choice.shares ?: start?.shares
    val shares: Double? get() = sharesNow?.let { it * (1 + shareChange / 100) }

    val inputs: DcfInputs?
        get() {
            val cash = startCash?.takeIf { it > 0 } ?: return null
            val count = shares?.takeIf { it > 0 } ?: return null
            return DcfInputs(cash, count, netCash, growth, discount, terminal)
        }

    val result: DcfResult? get() = inputs?.let(Dcf::value)

    /** The price of one share: typed, or the typed market cap over the shares. */
    val price: Double? get() = choice.price ?: choice.marketCap?.let { cap -> shares?.let { cap / it } }

    /** The price of the whole company: typed, or the typed share price times the shares. */
    val marketCap: Double? get() = choice.marketCap ?: choice.price?.let { p -> shares?.let { p * it } }

    /** How far the price is above (+) or below (-) the value, in percent of the value. Null when the value is not above zero. */
    val priceGap: Double?
        get() {
            val value = result?.perShare?.takeIf { it > 0 } ?: return null
            return price?.let { (it / value - 1) * 100 }
        }

    val growthInPrice: Double? get() = price?.let { p -> inputs?.let { Dcf.growthInPrice(it, p) } }

    /** With no [growthInPrice]: true when even [Dcf.IMPLIED_MAX] a year gives less than the price, false when even [Dcf.IMPLIED_MIN] gives more. */
    val priceOverReach: Boolean?
        get() {
            val p = price ?: return null
            val top = inputs?.let { Dcf.value(it.copy(growth = Dcf.IMPLIED_MAX)) }?.perShare ?: return null
            return p > top
        }
}
