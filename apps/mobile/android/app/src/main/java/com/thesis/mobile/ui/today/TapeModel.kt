package com.thesis.mobile.ui.today

import androidx.compose.runtime.Immutable
import com.thesis.mobile.model.MarketTapeFamily
import com.thesis.mobile.model.MarketTapeMoveView
import com.thesis.mobile.model.MarketTapeView
import com.thesis.mobile.ui.components.TapeItem
import com.thesis.mobile.ui.copy.TodayCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.marketTone
import kotlin.math.abs

/*
 * The market tape view model (docs/app-redesign/DESIGN-DIRECTION.md 5.5, 5.6 block 3, 5.7 chapter 01): the
 * structured `market_tape` the Pulse already carries, formatted once for the Home tape row and the Pulse Markets
 * rows. Tone follows the instrument family the server sent (`marketTone`): indices and commodities by sign;
 * volatility, rates, the dollar and credit spreads always neutral (sign only). A dated snapshot, never live.
 */

/** One instrument, formatted. [change] is the compact change the tape shows; [delta] the full one for rows. */
@Immutable
data class TapeLine(
    val id: String,
    /** Short name for the tape ("10Y", "Dollar"). */
    val short: String,
    /** Full name for rows and TalkBack ("10-year Treasury yield"). */
    val name: String,
    val level: String,
    /** Compact change: "+0.7%", "−3 bps". */
    val change: String,
    /** Row delta: "+40.44 · +0.7%", "−3 bps". */
    val delta: String,
    val tone: Tone,
    val family: MarketTapeFamily,
    val sourceName: String? = null,
    val sourceUrl: String? = null,
)

object TapeModel {

    /** The tape's instruments in reading order: indices, rates, volatility, the dollar, commodities, credit. */
    fun lines(tape: MarketTapeView?): List<TapeLine> {
        if (tape == null) return emptyList()
        return tape.moves
            .withIndex()
            .sortedWith(compareBy({ familyRank(it.value.family) }, { it.index }))
            .map { line(it.value) }
    }

    /**
     * Home's briefing tape (spec 5.6 block 3): the S&P 500, the Nasdaq 100, the 10-year, the VIX, the dollar and
     * WTI, each by instrument id (the closest series the issue carries: the Nasdaq Composite, the broad dollar), else
     * the first line of its family. The Pulse's Markets chapter keeps every line. All lines when none matches.
     */
    fun homeLines(lines: List<TapeLine>): List<TapeLine> {
        fun pick(ids: List<String>, fallback: (TapeLine) -> Boolean): TapeLine? =
            ids.firstNotNullOfOrNull { id -> lines.firstOrNull { it.id.uppercase() == id } } ?: lines.firstOrNull(fallback)
        val picked = listOfNotNull(
            pick(listOf("SP500", "SPX")) { it.family == MarketTapeFamily.CoreIndex },
            pick(listOf("NASDAQ100", "NDX", "NASDAQCOM")) { it.name.contains("Nasdaq", ignoreCase = true) },
            pick(listOf("DGS10")) { it.family == MarketTapeFamily.Rates },
            pick(listOf("VIXCLS", "VIX")) { it.family == MarketTapeFamily.Volatility },
            pick(listOf("DXY", "DTWEXBGS")) { it.family == MarketTapeFamily.Currency },
            pick(listOf("DCOILWTICO", "WTI")) { it.family == MarketTapeFamily.Commodity },
        ).distinctBy { it.id }
        return picked.ifEmpty { lines }
    }

    /**
     * IEX asks for a credit and a link to its terms. Here it reads "IEX data" (the owner, 2026-12-28); the credit line in
     * IEX's own words is in Settings, under licences. Null when the tape has no price from IEX.
     */
    fun credit(lines: List<TapeLine>): SourceRef? {
        val fund = lines.firstOrNull { isIex(it.sourceUrl) } ?: return null
        val url = fund.sourceUrl ?: return null
        return SourceRef(TodayCopy.IEX, url, null)
    }

    fun isIex(url: String?): Boolean = PulseText.host(url)?.let { it == "iex.io" || it.endsWith(".iex.io") } == true

    /** The kit's tape items for the Home `TapeRow`. */
    fun items(lines: List<TapeLine>): List<TapeItem> = lines.map { TapeItem(it.short, it.level, it.change, it.tone) }

    /** Tab-separated text ("Copy as table"): instrument, level, change, % change; pastes into a spreadsheet. */
    fun tsv(tape: MarketTapeView?): String {
        val rows = lines(tape)
        if (rows.isEmpty()) return ""
        val moves = tape!!.moves.associateBy { it.instrumentId }
        val header = listOf("Market", "Level", "Change", "Change, %").joinToString("\t")
        val body = rows.map { line ->
            val move = moves[line.id]
            listOf(
                line.name,
                line.level,
                move?.let { changeText(it) } ?: "",
                move?.dailyChangePct?.let { Fmt.signedPct(it) } ?: "",
            ).joinToString("\t")
        }
        val credit = credit(rows)?.let { "${it.label}\t${it.url}" }
        return (listOf(header) + body + listOfNotNull(credit)).joinToString("\n")
    }

    fun line(move: MarketTapeMoveView): TapeLine {
        val change = move.dailyChange ?: move.dailyChangePct ?: Double.NaN
        return TapeLine(
            id = move.instrumentId,
            short = shortName(move),
            name = longName(move),
            level = level(move),
            change = compactChange(move),
            delta = rowDelta(move),
            tone = if (change.isNaN()) Tone.Unknown else marketTone(move.family, change),
            family = move.family,
            sourceName = move.sourceName,
            sourceUrl = move.sourceUrl,
        )
    }

    private fun familyRank(family: MarketTapeFamily): Int = when (family) {
        MarketTapeFamily.CoreIndex -> 0
        MarketTapeFamily.Rates -> 1
        MarketTapeFamily.Volatility -> 2
        MarketTapeFamily.Currency -> 3
        MarketTapeFamily.Commodity -> 4
        MarketTapeFamily.Credit -> 5
        MarketTapeFamily.Sector -> 6
        MarketTapeFamily.Unknown -> 7
    }

    /** True when the level is a rate in percent: changes are then points, never "%". */
    private fun isRate(move: MarketTapeMoveView): Boolean =
        move.unit?.lowercase() == "percent" || move.family == MarketTapeFamily.Rates

    fun level(move: MarketTapeMoveView): String {
        val v = move.value ?: return Fmt.NOT_DISCLOSED
        return when (move.unit?.lowercase()) {
            "percent" -> Fmt.pct(v, dp = 2)
            // A price level in full ("$2,650.12"), not Fmt.money's compact form ("$2.65K"); the prefix is Fmt's,
            // after the sign as money is written ("−$37.63").
            "usd_per_barrel", "usd", "price", "usd_per_ounce" ->
                (if (v < 0) Fmt.MINUS else "") + Fmt.currencyPrefix("USD") + Fmt.number(abs(v), 2)
            else -> Fmt.number(v, 2)
        }
    }

    /** A rate's change in points, two decimals as the level has ("4.29%"): "−0.03 points", "0.00 points". */
    private fun ratePoints(c: Double): String =
        (if (Math.round(c * 100) > 0L) "+" else "") + Fmt.number(c, 2) + " points"

    /** Points change for non-rates: "+40.44", "−0.78". */
    private fun changeText(move: MarketTapeMoveView): String {
        val c = move.dailyChange ?: return ""
        if (isRate(move)) return ratePoints(c)
        val sign = if (Math.round(c * 100) == 0L) "" else if (c > 0) "+" else ""
        return sign + Fmt.number(c, 2)
    }

    private fun compactChange(move: MarketTapeMoveView): String = when {
        isRate(move) && move.dailyChange != null -> ratePoints(move.dailyChange)
        move.dailyChangePct != null -> Fmt.signedPct(move.dailyChangePct)
        move.dailyChange != null -> changeText(move)
        else -> ""
    }

    private fun rowDelta(move: MarketTapeMoveView): String = when {
        isRate(move) && move.dailyChange != null -> ratePoints(move.dailyChange)
        move.dailyChange != null && move.dailyChangePct != null ->
            "${changeText(move)} · ${Fmt.signedPct(move.dailyChangePct)}"
        move.dailyChangePct != null -> Fmt.signedPct(move.dailyChangePct)
        move.dailyChange != null -> changeText(move)
        else -> ""
    }

    private val ShortById = mapOf(
        "SP500" to "S&P 500",
        "SPX" to "S&P 500",
        "NASDAQCOM" to "Nasdaq",
        "NASDAQ100" to "Nasdaq 100",
        "NDX" to "Nasdaq 100",
        "DJIA" to "Dow",
        "RUT" to "Russell 2000",
        "VIXCLS" to "VIX",
        "VIX" to "VIX",
        "DGS2" to "2Y",
        "DGS10" to "10Y",
        "DGS30" to "30Y",
        "DCOILWTICO" to "WTI",
        "WTI" to "WTI",
        "DCOILBRENTEU" to "Brent",
        "DTWEXBGS" to "Dollar",
        "DXY" to "DXY",
        "BAMLH0A0HYM2" to "Risky debt",
        "BAMLC0A0CM" to "Safe debt",
    )

    private val LongById = mapOf(
        "SP500" to "S&P 500",
        "SPX" to "S&P 500",
        "NASDAQCOM" to "Nasdaq Composite",
        "NASDAQ100" to "Nasdaq 100",
        "NDX" to "Nasdaq 100",
        "DJIA" to "Dow Jones Industrial Average",
        "RUT" to "Russell 2000",
        "VIXCLS" to "VIX",
        "VIX" to "VIX",
        "DGS2" to "2-year Treasury yield",
        "DGS10" to "10-year Treasury yield",
        "DGS30" to "30-year Treasury yield",
        "DCOILWTICO" to "WTI crude, $ a barrel",
        "WTI" to "WTI crude, $ a barrel",
        "DCOILBRENTEU" to "Brent crude, $ a barrel",
        "DTWEXBGS" to "Dollar index, broad",
        "DXY" to "Dollar index (DXY)",
        "BAMLH0A0HYM2" to "Extra interest on risky company debt",
        "BAMLC0A0CM" to "Extra interest on safe company debt",
    )

    fun shortName(move: MarketTapeMoveView): String {
        ShortById[move.instrumentId.uppercase()]?.let { return it }
        val label = move.label.trim()
        Regex("(?i)treasury\\s*(\\d{1,2})\\s*y").find(label)?.let { return "${it.groupValues[1]}Y" }
        return when {
            label.contains("Dow Jones", ignoreCase = true) -> "Dow"
            label.contains("dollar", ignoreCase = true) -> "Dollar"
            label.contains("high yield", ignoreCase = true) -> "Risky debt"
            label.contains("Nasdaq Composite", ignoreCase = true) -> "Nasdaq"
            else -> label
        }
    }

    fun longName(move: MarketTapeMoveView): String {
        LongById[move.instrumentId.uppercase()]?.let { return it }
        val label = move.label.trim()
        Regex("(?i)treasury\\s*(\\d{1,2})\\s*y").find(label)?.let { return "${it.groupValues[1]}-year Treasury yield" }
        return label
    }
}
