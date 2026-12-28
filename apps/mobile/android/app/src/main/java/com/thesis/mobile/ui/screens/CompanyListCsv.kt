package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.HoldingView
import java.math.BigDecimal
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.util.Locale

/**
 * Your companies as a CSV file, a simple table: the columns the import reads (`supabase/functions/_lib/store/holdings_csv.ts`)
 * and the company's name, so an exported file can be imported again. A company without a number of shares has empty
 * cells there; the import then only follows it.
 */
object CompanyListCsv {

    private const val HEADER = "ticker,company,shares,cost_basis"

    /** `thesis-companies-2026-12-28.csv` */
    fun fileName(today: LocalDate): String = "thesis-companies-$today.csv"

    /**
     * Excel takes the marks of the phone's region: where a decimal is written 10,5 the cells stand between semicolons, as
     * in most of Europe. With commas everything would land in the first column there.
     */
    fun build(
        tickers: List<String>,
        companyNames: Map<String, String>,
        holdings: List<HoldingView>,
        locale: Locale = Locale.getDefault(Locale.Category.FORMAT),
    ): String {
        val isDecimalComma = DecimalFormatSymbols.getInstance(locale).decimalSeparator == ','
        val separator = if (isDecimalComma) ";" else ","
        val held = holdings.associateBy { it.ticker.trim().uppercase() }
        fun number(value: Double?): String =
            value?.let { BigDecimal.valueOf(it).stripTrailingZeros() }
                // 1.234 can also be read as 1234, and the import refuses such a file: 1.2340 is clear.
                ?.let { if (it.scale() == 3) it.setScale(4) else it }?.toPlainString().orEmpty()
                .let { if (isDecimalComma) it.replace('.', ',') else it }
        val rows = tickers.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct().sorted().map { ticker ->
            listOf(ticker, quoted(companyNames[ticker].orEmpty()), number(held[ticker]?.shares), number(held[ticker]?.costBasis))
        }
        // The mark at the start tells Excel that the file is UTF-8, so É and ö stay as they are.
        return "\uFEFF" + (listOf(HEADER.split(",")) + rows).joinToString("\r\n", postfix = "\r\n") { it.joinToString(separator) }
    }

    private fun quoted(text: String): String {
        val line = text.replace(Regex("\\s+"), " ").trim()
        return if (line.any { it == ',' || it == ';' || it == '"' }) "\"" + line.replace("\"", "\"\"") + "\"" else line
    }
}
