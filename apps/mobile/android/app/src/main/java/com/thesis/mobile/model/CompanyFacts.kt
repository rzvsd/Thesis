package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

/**
 * What Thesis knows about any US company without a Deep Dive (`GET /v1/companies/:ticker`): the figures and filings
 * the company gave the SEC. Every figure is null when the filing did not give it, never zero.
 */
data class CompanyFactsView(
    val ticker: String,
    val companyName: String?,
    val keyNumbers: CompanyKeyNumbersView?,
    /** Newest first. */
    val filings: List<CompanyFilingView>,
    /** The SEC could not be read just now: what is here is an older copy, or nothing yet. */
    val secUnavailable: Boolean,
    /**
     * Up to eleven fiscal years with margins, cash, debt and shares, oldest first, in the shape of a report's own
     * yearly rows: Compare and the DCF calculator read a company without a Deep Dive from here.
     */
    val history: List<FinancialHistoryRowView> = emptyList(),
    /** The currency of [history]. */
    val historyCurrency: String? = null,
    /** Up to twelve single quarters worked out from the reports, oldest first, in the same shape. */
    val quarterHistory: List<FinancialHistoryRowView> = emptyList(),
    /** The currency of [quarterHistory]. */
    val quarterHistoryCurrency: String? = null,
    /** Its score; null while it is not known (the SEC did not answer, or an older server). */
    val score: CompanyScore? = null,
) {
    /** No quarters because the SEC did not answer: they are not loaded, which does not say that the company has none. */
    val quartersUnread: Boolean get() = secUnavailable && quarterHistory.isEmpty()
}

data class CompanyKeyNumbersView(
    /** The reporting currency, "USD". */
    val currency: String,
    /** Up to five fiscal years, oldest first. */
    val years: List<CompanyYearView>,
    /** The latest quarter; null when the newest report is an annual one. */
    val quarter: CompanyQuarterView?,
)

data class CompanyYearView(
    val fiscalYear: Int,
    val periodEnd: String?,
    val revenue: Double? = null,
    val netIncome: Double? = null,
    val operatingIncome: Double? = null,
    val freeCashFlow: Double? = null,
    val cash: Double? = null,
    val epsDiluted: Double? = null,
)

data class CompanyQuarterView(
    val periodEnd: String,
    val revenue: Double?,
    val revenueYearAgo: Double?,
    val netIncome: Double?,
    val netIncomeYearAgo: Double?,
)

data class CompanyFilingView(
    val accession: String,
    /** "10-Q", "8-K". */
    val form: String,
    val title: String,
    /** When the SEC accepted it (ISO 8601). */
    val acceptedAt: String?,
    val url: String,
)

object CompanyFactsParser {

    /** The answer of `GET /v1/companies/:ticker`; null when it has no ticker. Never throws. */
    fun parse(json: JSONObject?): CompanyFactsView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.text("ticker")?.uppercase() ?: return null
        return CompanyFactsView(
            ticker = ticker,
            companyName = data.text("company_name"),
            keyNumbers = data.optJSONObject("key_numbers")?.let(::keyNumbers),
            filings = data.optJSONArray("filings").objects().mapNotNull(::filing),
            secUnavailable = data.optBoolean("sec_unavailable", false),
            history = data.optJSONObject("history")?.optJSONArray("years").objects().mapNotNull(::historyRow)
                .sortedBy { it.fiscalYear },
            historyCurrency = data.optJSONObject("history")?.text("currency"),
            quarterHistory = data.optJSONObject("quarter_history")?.optJSONArray("quarters").objects().mapNotNull(::quarterRow)
                .sortedBy { it.fiscalYear * 4 + (it.fiscalQuarter ?: 0) },
            quarterHistoryCurrency = data.optJSONObject("quarter_history")?.text("currency"),
            // Without numbers from a SEC that did not answer, "too few numbers" would be a guess.
            score = data.takeIf { it.has("eight_checks") }?.let { EightChecksParser.score(it.optJSONObject("eight_checks")) }
                ?.takeIf { it is CompanyScore.Known || !data.optBoolean("sec_unavailable", false) },
        )
    }

    private fun historyRow(y: JSONObject): FinancialHistoryRowView? {
        val year = y.optInt("fiscal_year", 0).takeIf { it > 0 } ?: return null
        return figures(y, "$year-FY", "annual", year, quarter = null)
    }

    private fun quarterRow(q: JSONObject): FinancialHistoryRowView? {
        val year = q.optInt("fiscal_year", 0).takeIf { it > 0 } ?: return null
        val quarter = q.optInt("fiscal_quarter", 0).takeIf { it in 1..4 } ?: return null
        return figures(q, "$year-Q$quarter", "quarterly", year, quarter)
    }

    private fun figures(y: JSONObject, period: String, type: String, year: Int, quarter: Int?) =
        FinancialHistoryRowView(
            period = period,
            periodType = type,
            fiscalYear = year,
            fiscalQuarter = quarter,
            revenue = y.number("revenue"),
            // Percent, as in the rows of a live report.
            grossMargin = y.number("gross_margin"),
            operatingMargin = y.number("operating_margin"),
            netIncome = y.number("net_income"),
            freeCashFlow = y.number("free_cash_flow"),
            debtTotal = y.number("debt"),
            cashAndEquivalents = y.number("cash"),
            sharesOutstanding = y.number("shares"),
            periodStart = y.text("period_start"),
            periodEnd = y.text("period_end"),
            filed = y.text("filed"),
            recountedSince = y.optInt("recounted_since", 0),
        )

    /** The notes of `GET /v1/notes`, as trail entries keyed by [companyNoteKey]. Never throws. */
    fun parseNotes(json: JSONObject?): List<NoteTrailEntry> =
        json?.optJSONArray("data").objects().mapNotNull(::note)

    /** The note of `GET` or `PUT /v1/companies/:ticker/note`; an empty text means there is none. */
    fun parseNote(json: JSONObject?): NoteTrailEntry? = json?.optJSONObject("data")?.let(::note)

    private fun note(o: JSONObject): NoteTrailEntry? {
        val ticker = o.text("ticker")?.uppercase() ?: return null
        return NoteTrailEntry(
            reportId = companyNoteKey(ticker),
            ticker = ticker,
            text = if (o.isNull("content")) "" else o.optString("content", ""),
            updatedAt = o.text("updated_at"),
            filingPeriod = null,
            verdict = null,
        )
    }

    internal fun keyNumbers(o: JSONObject): CompanyKeyNumbersView? {
        val years = o.optJSONArray("years").objects().mapNotNull { y ->
            val year = y.optInt("fiscal_year", 0).takeIf { it > 0 } ?: return@mapNotNull null
            CompanyYearView(
                fiscalYear = year,
                periodEnd = y.text("period_end"),
                revenue = y.number("revenue"),
                netIncome = y.number("net_income"),
                operatingIncome = y.number("operating_income"),
                freeCashFlow = y.number("free_cash_flow"),
                cash = y.number("cash"),
                epsDiluted = y.number("eps_diluted"),
            )
        }.sortedBy { it.fiscalYear }
        val quarter = o.optJSONObject("quarter")?.let { q ->
            q.text("period_end")?.let { end ->
                CompanyQuarterView(
                    periodEnd = end,
                    revenue = q.number("revenue"),
                    revenueYearAgo = q.number("revenue_year_ago"),
                    netIncome = q.number("net_income"),
                    netIncomeYearAgo = q.number("net_income_year_ago"),
                )
            }
        }
        if (years.isEmpty() && quarter == null) return null
        return CompanyKeyNumbersView(o.text("currency") ?: "USD", years, quarter)
    }

    private fun filing(o: JSONObject): CompanyFilingView? {
        // Only a link to the SEC itself is ever opened from a row.
        val url = o.text("url")?.takeIf { it.startsWith("https://www.sec.gov/") } ?: return null
        val form = o.text("form") ?: return null
        return CompanyFilingView(
            accession = o.text("accession") ?: url,
            form = form,
            title = o.text("title") ?: form,
            acceptedAt = o.text("accepted_at"),
            url = url,
        )
    }

    private fun JSONArray?.objects(): List<JSONObject> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }

    private fun JSONObject.number(key: String): Double? =
        if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }
}

private const val COMPANY_NOTE_PREFIX = "company:"

/**
 * The key of the user's own note on [ticker], in the place a report note has its report's id: the notes cache, the
 * Notes view, search and the export then hold both kinds without a second store.
 */
fun companyNoteKey(ticker: String): String = COMPANY_NOTE_PREFIX + ticker.trim().uppercase()

fun isCompanyNoteKey(key: String): Boolean = key.startsWith(COMPANY_NOTE_PREFIX)

/** The ticker of a [companyNoteKey]; null for a report's id. */
fun companyNoteTicker(key: String): String? = key.takeIf(::isCompanyNoteKey)?.removePrefix(COMPANY_NOTE_PREFIX)?.ifBlank { null }
